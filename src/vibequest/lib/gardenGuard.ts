/**
 * Garden Guard (Jack, Dec 22 2026): the single-player Boss Rush used to be
 * the Root Pack. It is now one fight in three phases, all drawn in code:
 *
 *   1. Big Dig the Shovel. It hangs over one half of the garden, shakes, and
 *      slams down on that side; run to the other side. It sticks in the dirt
 *      for a moment after each slam. Shoot it until it snaps.
 *   2. Lenny the Lizard. Flies buzz into a shape in the sky (a triangle, a
 *      circle or a square), trace it once so you can see it, and then his
 *      tongue shoots out and follows the same path, eating them. Stay off
 *      the line, or jump the tongue's tip when it comes along the bottom.
 *   3. Super Fly. A fly lands on a bag of fertilizer that turns out to have
 *      superpowers in it, and grows. It spits three triangles at a time, each
 *      in its own random direction, and they fly dead straight off screen.
 *
 * Everything is a function of the engine's clock and plain state, so the
 * page's hook (`window.__garden`) can jump to a phase, hurt a boss or freeze
 * the player for a script.
 */
import type { TouchState } from '@/vibequest/components/TouchGamepad';
import { holdGoofy, releaseGoofy, type GoofyKit } from '@/vibequest/lib/goofyAudio';

export interface GardenConfig {
  onScoreUpdate: (score: number) => void;
  onPlayerHit: (hp: number) => void;
  onGameOver: () => void;
  onVictory: () => void;
  onBossHealthUpdate: (health: number, max: number) => void;
  onPhase?: (phase: number, name: string) => void;
}

export const GARDEN_BOSSES = [
  { name: 'Big Dig the Shovel', hp: 250 },
  { name: 'Lenny the Lizard', hp: 300 },
  { name: 'Super Fly', hp: 350 },
] as const;

const W = 900;
const H = 550;
const GROUND_Y = 450;
const GRAVITY = 1500;
const JUMP_V = -640;
const MOVE = 330;
/** Jack, Dec 22 2026: the same blaster as Metal Mechanics (speed, rate, look, 5 a hit). */
const SHOOT_EVERY = 0.22;
const BOLT_SPEED = 780;
const BOLT_DMG = 5;
/** Jack, Dec 22 2026: a health bar like Metal Mechanics (100 HP), not hearts. */
const PLAYER_MAX_HP = 100;
/** What each thing takes off you. */
const DMG = { slam: 30, tongue: 15, triangle: 10, fly: 15, hammer: 10, spike: 10, bee: 10 } as const;
/**
 * The weed (Jack, Dec 22): in phase 2 a little weed waits in the bottom-left
 * corner, pops up now and then and shoots three spikes along the ground,
 * evenly spaced, slow enough to hop one at a time.
 */
const WEED_X = 34, WEED_H = 74, SPIKE_SPEED = 300, SPIKE_GAP = 0.55, SPIKE_Y = GROUND_Y - 20;
/** Clearing a phase gives some back. */
const PHASE_HEAL = 25;
const INVULN = 1.4;
const PW = 50;
const PH = 60;

type Mode = 'ready' | 'banner' | 'intro' | 'fight' | 'dying' | 'won' | 'lost';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; g: number; glow?: boolean; grow?: boolean; spin?: number; rot?: number; kind?: 'dot' | 'chip' | 'leaf' }
interface Bolt { x: number; y: number; vx: number; vy: number; life: number }
/** Jack, Dec 22 2026: flowers the fertilizer grows in the Super Fly's garden, to stand on. */
const FLOWERS = [
  { x: 150, h: 95, petal: '#ff7eb6', grow: 0.0, bob: 0 },
  { x: 360, h: 165, petal: '#b48cff', grow: 0.35, bob: 0 },
  // Jack: a fourth flower that keeps rising and sinking, a moving platform
  { x: 500, h: 130, petal: '#6fd3ff', grow: 0.5, bob: 60 },
  { x: 800, h: 120, petal: '#ffb347', grow: 0.7, bob: 0 },
] as const;
/** The bobbing flower's rhythm (radians a second). */
const FLOWER_BOB = 1.15;
/** Jack: now and then (4 in 16) the Super Fly flutters off and a bee mini boss flies in. */
const BEE_CHANCE = 4 / 16;
const BEE_HP = 20;
const BEE_SHOTS = 3;
const BEE_SHOT_SPEED = 330;
/** Jack: the bee waits 0.9 s from one triangle to the next (windup included). */
const BEE_GAP = 0.9;
const FLOWER_W = 96;
/** Jack, Dec 22 2026: the shovel at half its old size (drawn scaled about its blade tip). */
const SH = 0.5;
const SH_HOVER = 320, SH_LIFT = 292;
/** The rogue hammer that runs across the shovel's garden, as tall as you. */
const HAMMER_SPEED = 290;
/** Jack: you can shoot the hammer until its head gets knocked off (4 bolts). */
const HAMMER_HP = 20;
/** Jack: mid-run the hammer flings a screwdriver straight up with one arm, never breaking stride. */
const THROW_T = 0.5;          // the whole arm move, seconds
const THROW_RELEASE = 0.26;   // when it leaves the hand, seconds into the move
const SCREW_UP = 1100;        // launch speed, px/s, straight up
const SCREW_G = 1400;         // gravity on the way down, px/s^2
const SCREW_HANG = 0.55;      // seconds off the top of the screen before it falls
const FLOWER_GROW = 1.4;
interface Tri { x: number; y: number; vx: number; vy: number; rot: number; spin: number; age: number; bee?: boolean }
interface Fly { x: number; y: number; vx: number; vy: number; seed: number; eaten: boolean; stuck: boolean; off: number }

/** A closed path sampled finely, with its cumulative length, for the lizard's shapes. */
interface Path { kind: 'triangle' | 'circle' | 'square'; pts: { x: number; y: number }[]; cum: number[]; len: number }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeIn = (t: number) => t * t;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function makePath(kind: Path['kind'], cx: number, bottom: number, size: number): Path {
  const raw: { x: number; y: number }[] = [];
  const poly = (vs: { x: number; y: number }[]) => {
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i], b = vs[(i + 1) % vs.length];
      for (let k = 0; k < 40; k++) raw.push({ x: lerp(a.x, b.x, k / 40), y: lerp(a.y, b.y, k / 40) });
    }
    raw.push({ ...vs[0] });
  };
  if (kind === 'triangle') {
    const h = size * 0.87;
    poly([{ x: cx, y: bottom - h }, { x: cx + size / 2, y: bottom }, { x: cx - size / 2, y: bottom }]);
  } else if (kind === 'square') {
    poly([{ x: cx + size / 2, y: bottom - size }, { x: cx + size / 2, y: bottom }, { x: cx - size / 2, y: bottom }, { x: cx - size / 2, y: bottom - size }]);
  } else {
    const r = size / 2, cy = bottom - r;
    for (let k = 0; k <= 160; k++) {
      const a = -Math.PI / 4 + (k / 160) * Math.PI * 2;
      raw.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  }
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  return { kind, pts: raw, cum, len: cum[cum.length - 1] };
}

/** The point a fraction u (0..1, wrapping) of the way round a path. */
function pathAt(p: Path, u: number) {
  const d = (((u % 1) + 1) % 1) * p.len;
  let lo = 0, hi = p.cum.length - 1;
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (p.cum[m] <= d) lo = m; else hi = m; }
  const seg = p.cum[hi] - p.cum[lo] || 1;
  const t = (d - p.cum[lo]) / seg;
  return { x: lerp(p.pts[lo].x, p.pts[hi].x, t), y: lerp(p.pts[lo].y, p.pts[hi].y, t) };
}

export class GardenGuardEngine {
  private ctx: CanvasRenderingContext2D;
  private keys: Record<string, boolean> = {};
  private touch: TouchState = { left: false, right: false, jump: false, shoot: false };
  private teardown = new AbortController();
  private raf = 0;
  private last = 0;
  private running = false;
  /** Vibe Quest's shared goofy sound kit, held while this fight is mounted. */
  private sfx: GoofyKit | null = null;
  private images: Record<string, HTMLImageElement> = {};
  private scenery: HTMLCanvasElement | null = null;

  // the world
  private clock = 0;
  private mode: Mode = 'ready';
  private modeT = 0;
  private phase = 0; // 0, 1, 2
  private hp = 0;
  private hpMax = 1;
  private hitFlash = 0;
  private score = 0;
  private shake = 0;
  private particles: Particle[] = [];
  private bolts: Bolt[] = [];
  private god = false;

  private p = { x: 120, y: GROUND_Y - PH, vx: 0, vy: 0, onGround: true, jumps: 0, dir: 1, cool: 0, inv: 0, hp: PLAYER_MAX_HP, hurtFlash: 0, healFlash: 0, squash: 0, run: 0, jumpHeld: false, muzzle: 0 };

  // phase 1: the shovel
  private sh = { x: W / 2, y: 170, state: 'hover' as 'hover' | 'aim' | 'slam' | 'stuck' | 'pull', t: 1.2, side: 0, tilt: 0, follow: false, dirt: 0, combo: 0, tx: W / 2, stick: true, depth: 20 };
  /** the rogue hammer: x < -100 means off stage */
  private hm = { x: -200, run: 0, next: 5, alive: false, stepped: 0, hp: HAMMER_HP, flash: 0, dead: 0, head: { x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0 }, throwT: -1, thrown: false };
  /** the screwdriver: up (straight up from the hand), hang (off screen), down (falls under gravity only), stuck (in the dirt) */
  private sd = { state: 'none' as 'none' | 'up' | 'hang' | 'down' | 'stuck', x: 0, y: 0, vy: 0, t: 0, rot: 0 };
  // phase 2: the lizard
  private lz = { state: 'rest' as 'rest' | 'gather' | 'trace' | 'reach' | 'tongue' | 'retract' | 'gulp', t: 1.4, path: null as Path | null, tip: { x: 0, y: 0 }, u: 0, mouth: 0, chew: 0, x: W + 260, combo: 0, look: { x: 400, y: 200 } };
  private flies: Fly[] = [];
  private wd = { state: 'down' as 'down' | 'rise' | 'shoot' | 'sink', t: 5, shots: 0, recoil: 0 };
  private spikes: { x: number; life: number }[] = [];
  /** The bee mini boss (phase 3): flies in while the Super Fly is away, shoots single aimed triangles. */
  private bee = { state: 'none' as 'none' | 'in' | 'hover' | 'out' | 'dead', x: 0, y: 0, t: 0, wind: 0, shots: 0, hp: BEE_HP, flash: 0, side: 1, vy: 0, rot: 0, next: 8, fromX: 0, hx: 0, hy: 0, recoil: 0 };
  // phase 3: the super fly
  /** Walk cycles (Kai, Dec 21: give them all walking animations): a phase per creature that runs with how fast it moves. */
  private gait = { t: -1, shX: 0, lzX: 0, sfX: 0, sh: 0, lz: 0, sf: 0, shV: 0, lzV: 0, sfV: 0 };
  private sf = { x: 620, y: 300, scale: 0.12, t: 1.6, wind: 0, recoil: 0, glow: 0, path: 0, intro: 0, dir: -1, volley: 0 };
  private tris: Tri[] = [];
  /** seconds the flowers have been growing */
  private flowerT = 0;

  constructor(private canvas: HTMLCanvasElement, private config: GardenConfig) {
    this.ctx = canvas.getContext('2d')!;
    const sig = { signal: this.teardown.signal };
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    }, sig);
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; }, sig);
    window.addEventListener('blur', () => { this.keys = {}; }, sig);
    (window as unknown as { __garden?: unknown }).__garden = {
      state: () => ({
        mode: this.mode, phase: this.phase + 1, hp: Math.ceil(this.hp), playerHp: this.p.hp,
        player: { x: Math.round(this.p.x), y: Math.round(this.p.y) },
        shovel: { state: this.sh.state, side: this.sh.side, x: Math.round(this.sh.x), y: Math.round(this.sh.y) },
        lizard: { state: this.lz.state, shape: this.lz.path?.kind ?? null, flies: this.flies.filter(f => !f.eaten).length },
        fly: { scale: +this.sf.scale.toFixed(2), x: Math.round(this.sf.x), y: Math.round(this.sf.y) }, triangles: this.tris.length,
        hammer: this.hm.alive ? Math.round(this.hm.x) : null, weed: this.wd.state, bee: { state: this.bee.state, hp: this.bee.hp, shots: this.bee.shots, x: Math.round(this.bee.x), y: Math.round(this.bee.y) }, flowerTops: FLOWERS.map((_, i) => { const t = this.flowerTop(i); return t === null ? null : Math.round(t); }), spikes: this.spikes.map(s => Math.round(s.x)), hammerHp: this.hm.hp, hammerDead: this.hm.dead > 0, screw: { state: this.sd.state, x: Math.round(this.sd.x), y: Math.round(this.sd.y) },
      }),
      phase: (n: number) => { this.startPhase(clamp(n, 1, 3) - 1, true); },
      hurt: (n: number) => { this.damage(n); },
      heal: () => { this.p.hp = PLAYER_MAX_HP; this.config.onPlayerHit(this.p.hp); },
      place: (x: number) => { this.p.x = x; this.p.y = GROUND_Y - PH; this.p.vx = 0; this.p.vy = 0; },
      hammer: (x?: number) => { if (x != null && this.hm.alive) this.hm.x = x; else this.hm.next = 0; },
      god: (on = true) => { this.god = on; },
      weed: () => { this.wd.state = 'down'; this.wd.t = 0; },
      bee: () => { if (this.phase === 2 && this.bee.state === 'none') this.startBee(); },
      snapshot: () => this.canvas.toDataURL('image/jpeg', 0.8),
    };
  }

  async loadImage(src: string, key: string) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { this.images[key] = img; resolve(); };
      img.onerror = () => resolve();
      img.src = src;
    });
  }

  setTouchControls(s: TouchState) { this.touch = s; }

  /** Draw the first frame behind the menu. */
  init() {
    this.reset();
    this.render();
  }

  private reset() {
    this.clock = 0;
    this.score = 0;
    this.particles = []; this.bolts = []; this.tris = []; this.flies = [];
    Object.assign(this.p, { x: 120, y: GROUND_Y - PH, vx: 0, vy: 0, onGround: true, jumps: 0, dir: 1, cool: 0, inv: 0, hp: PLAYER_MAX_HP, hurtFlash: 0, healFlash: 0, squash: 0 });
    this.config.onScoreUpdate(0);
    this.config.onPlayerHit(PLAYER_MAX_HP);
    this.startPhase(0, false);
    this.mode = 'ready';
  }

  start() {
    if (this.running) return;
    if (this.mode === 'ready') { this.mode = 'banner'; this.modeT = 0; }
    this.running = true;
    this.initAudio();
    this.last = performance.now();
    const loop = (t: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  restart() {
    this.stop();
    this.reset();
    this.start();
  }

  dispose() {
    this.stop();
    this.teardown.abort();
    if (this.sfx) { this.sfx = null; releaseGoofy(); }
    const w = window as unknown as { __garden?: unknown };
    delete w.__garden;
  }

  // ---------------------------------------------------------------- sound
  private initAudio() {
    if (!this.sfx) this.sfx = holdGoofy();
    else this.sfx.resume();
  }
  /** Where a sound is on screen, so the kit can pan it. */
  private at(x: number) { return { x, width: W }; }

  // ---------------------------------------------------------------- phases
  private startPhase(i: number, skipIntro: boolean) {
    this.phase = i;
    this.hpMax = GARDEN_BOSSES[i].hp;
    this.hp = this.hpMax;
    this.hitFlash = 0;
    this.tris = []; this.bolts = []; this.flowerT = 0;
    this.config.onBossHealthUpdate(this.hp, this.hpMax);
    this.config.onPhase?.(i + 1, GARDEN_BOSSES[i].name);
    Object.assign(this.sh, { x: W / 2, y: -120, state: 'hover', t: 1.0, tilt: 0, dirt: 0, combo: 0 });
    Object.assign(this.hm, { x: -200, run: 0, next: 4 + Math.random() * 3, alive: false });
    Object.assign(this.lz, { state: 'rest', t: 1.2, path: null, u: 0, mouth: 0, chew: 0, x: W + 260, combo: 0 });
    Object.assign(this.sf, { x: -60, y: 200, scale: 0.12, t: 1.6, wind: 0, recoil: 0, glow: 0, path: 0, intro: 0, dir: 1, volley: 0 });
    this.flies = [];
    this.spikes = [];
    Object.assign(this.wd, { state: 'down', t: 5 + Math.random() * 2, shots: 0, recoil: 0 });
    Object.assign(this.bee, { state: 'none', next: 8 + Math.random() * 3, hp: BEE_HP, shots: 0, flash: 0 });
    if (i === 1) this.spawnFlies();
    this.mode = skipIntro ? 'fight' : 'banner';
    this.modeT = 0;
    if (skipIntro) { this.sh.y = 255; this.lz.x = 0; this.sf.scale = 1; this.sf.x = 560; this.sf.y = 210; this.sf.intro = 1; }
  }

  private spawnFlies() {
    this.flies = [];
    for (let i = 0; i < 5; i++) {
      const fromLeft = Math.random() < 0.5;
      this.flies.push({ x: fromLeft ? -30 - i * 40 : W + 30 + i * 40, y: 80 + Math.random() * 160, vx: 0, vy: 0, seed: Math.random() * 100, eaten: false, stuck: false, off: i / 5 });
    }
  }

  private damage(n: number) {
    if (this.mode !== 'fight' || this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - n);
    this.hitFlash = 0.12;
    this.score += 10;
    this.config.onScoreUpdate(this.score);
    this.config.onBossHealthUpdate(this.hp, this.hpMax);
    if (this.hp <= 0) {
      this.mode = 'dying';
      this.modeT = 0;
      this.shake = 0.6;
      this.score += 500;
      this.config.onScoreUpdate(this.score);
      this.tris = [];
      this.sfx?.explosion(1.2, this.at(this.target()?.x ?? W / 2));
    }
  }

  private hurtPlayer(fromX: number, dmg: number) {
    const p = this.p;
    if (p.inv > 0 || this.god || this.mode !== 'fight') return;
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtFlash = 0.35;
    p.inv = INVULN;
    p.vx = (p.x + PW / 2 < fromX ? -1 : 1) * 260;
    p.vy = -320; p.onGround = false;
    this.shake = Math.max(this.shake, 0.25);
    this.sfx?.ouch(this.at(p.x), p.hp <= 25);
    for (let i = 0; i < 14; i++) this.emit({ x: p.x + PW / 2, y: p.y + PH / 2, vx: (Math.random() - 0.5) * 360, vy: -Math.random() * 300, life: 0.5, size: 3 + Math.random() * 3, color: '#ff4d6d', g: 600, glow: true });
    this.config.onPlayerHit(p.hp);
    if (p.hp <= 0) {
      this.mode = 'lost';
      this.modeT = 0;
      this.sfx?.sadTrombone();
      window.setTimeout(() => { this.stop(); this.config.onGameOver(); }, 1300);
    }
  }

  private emit(q: Omit<Particle, 'max'> & { max?: number }) {
    if (this.particles.length > 700) return;
    this.particles.push({ max: q.life, ...q });
  }

  /** Where your blaster aims: the boss you are fighting. */
  private target(): { x: number; y: number; r: number } | null {
    if (this.phase === 0) return { x: this.sh.x, y: this.sh.y - 120 * SH, r: 150 * SH };
    if (this.phase === 1) return { x: 700 + this.lz.x, y: 330, r: 48 };
    return { x: this.sf.x, y: this.sf.y, r: 46 * this.sf.scale };
  }

  // ---------------------------------------------------------------- update
  private update(dt: number) {
    this.clock += dt;
    this.modeT += dt;
    // the spilled fertilizer grows the flowers once the Super Fly has drunk
    if (this.phase === 2 && !(this.mode === 'intro' && this.modeT < 2.3) && this.mode !== 'banner') this.flowerT += dt;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    if (this.hitFlash > 0) this.hitFlash -= dt;

    if (this.mode === 'banner' && this.modeT > 2.1) { this.mode = 'intro'; this.modeT = 0; }
    if (this.mode === 'intro') this.updateIntro(dt);

    this.updatePlayer(dt);
    if (this.phase === 0 && (this.mode === 'fight' || this.mode === 'dying')) { this.updateHammer(dt); this.updateScrew(dt); }
    if (this.mode === 'fight') {
      if (this.phase === 0) this.updateShovel(dt);
      else if (this.phase === 1) { this.updateLizard(dt); this.updateWeed(dt); }
      else this.updateSuperFly(dt);
    }
    if (this.phase === 2 && (this.mode === 'fight' || this.mode === 'dying')) this.updateBee(dt);
    if (this.phase === 1) this.updateFlies(dt);
    this.updateSpikes(dt);
    if (this.mode === 'dying') this.updateDeath(dt);
    this.updateBolts(dt);
    this.updateTris(dt);

    for (const q of this.particles) {
      q.life -= dt;
      q.vy += q.g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.rot !== undefined && q.spin) q.rot += q.spin * dt;
      if (q.g > 300 && q.y > GROUND_Y + 4 && q.vy > 0) { q.y = GROUND_Y + 4; q.vy *= -0.3; q.vx *= 0.5; }
    }
    this.particles = this.particles.filter(q => q.life > 0);
  }

  private updateIntro(dt: number) {
    const k = this.modeT;
    if (this.phase === 0) {
      // the shovel drops in from above and settles
      this.sh.y = lerp(-120, SH_HOVER, easeOut(clamp(k / 1.0, 0, 1)));
      if (k > 1.2) { this.mode = 'fight'; this.modeT = 0; }
    } else if (this.phase === 1) {
      // Lenny scurries in from the right onto his rock
      this.lz.x = lerp(260, 0, easeOut(clamp(k / 1.4, 0, 1)));
      if (k > 1.7) { this.mode = 'fight'; this.modeT = 0; }
    } else {
      this.superFlyIntro(dt, k);
      if (k > 4.6) { this.mode = 'fight'; this.modeT = 0; this.sf.intro = 1; }
    }
  }

  /** A little fly buzzes in, lands on the fertilizer, drinks it, and grows. */
  private superFlyIntro(dt: number, k: number) {
    const bag = { x: 620, y: GROUND_Y - 96 };
    const f = this.sf;
    if (k < 1.4) {
      const t = easeInOut(k / 1.4);
      f.x = lerp(-40, bag.x, t) + Math.sin(k * 9) * 30 * (1 - t);
      f.y = lerp(120, bag.y, t) + Math.cos(k * 13) * 24 * (1 - t);
      f.scale = 0.12; f.dir = 1;
    } else if (k < 2.3) {
      // sipping: a bob, and green bubbles
      f.x = bag.x; f.y = bag.y + Math.abs(Math.sin(k * 14)) * 3;
      if (Math.random() < 0.4) this.emit({ x: bag.x + (Math.random() - 0.5) * 10, y: bag.y + 6, vx: (Math.random() - 0.5) * 20, vy: -40 - Math.random() * 30, life: 0.6, size: 2 + Math.random() * 2, color: '#9dff6a', g: -20, glow: true });
      if (k - dt < 1.5 && k >= 1.5) this.sfx?.bubble(this.at(bag.x));
    } else if (k < 4.0) {
      // power up: pulse bigger in steps, rising off the bag
      const t = (k - 2.3) / 1.7;
      const steps = Math.floor(t * 4) / 4;
      f.scale = lerp(0.12, 1, easeOut(clamp(steps + (t - steps) * 0.6 + Math.sin(k * 40) * 0.02, 0, 1)));
      f.y = lerp(bag.y, 230, easeOut(t));
      f.glow = 1;
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        this.emit({ x: f.x + Math.cos(a) * 80 * f.scale, y: f.y + Math.sin(a) * 80 * f.scale, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140, life: 0.5, size: 3, color: '#b6ff4a', g: 0, glow: true });
      }
      this.shake = Math.max(this.shake, 0.08);
      if (Math.floor((k - dt - 2.3) * 4 / 1.7) !== Math.floor((k - 2.3) * 4 / 1.7)) { this.sfx?.powerUp(this.at(f.x)); this.shake = 0.3; }
    } else {
      f.scale = 1;
      f.y = 230 + Math.sin(k * 3) * 6;
      if (k - dt < 4.0) { this.sfx?.bigZap(this.at(f.x)); this.shake = 0.5; for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; this.emit({ x: f.x, y: f.y, vx: Math.cos(a) * 320, vy: Math.sin(a) * 320, life: 0.6, size: 4, color: '#c8ff6a', g: 0, glow: true }); } }
    }
  }

  private updatePlayer(dt: number) {
    const p = this.p;
    const canAct = this.mode !== 'lost' && this.mode !== 'won';
    const left = canAct && (this.keys.ArrowLeft || this.keys.KeyA || this.touch.left);
    const right = canAct && (this.keys.ArrowRight || this.keys.KeyD || this.touch.right);
    const jump = canAct && (this.keys.ArrowUp || this.keys.KeyW || this.keys.Space || this.touch.jump);
    const shoot = canAct && (this.keys.KeyX || this.keys.KeyZ || this.keys.ControlLeft || this.keys.ControlRight || this.keys.KeyJ || this.touch.shoot);
    const want = (right ? 1 : 0) - (left ? 1 : 0);
    if (want !== 0) { p.vx = lerp(p.vx, want * MOVE, Math.min(1, dt * 14)); p.dir = want; }
    else p.vx = lerp(p.vx, 0, Math.min(1, dt * (p.onGround ? 12 : 3)));
    if (jump && !p.jumpHeld) {
      if (p.onGround) { p.vy = JUMP_V; p.onGround = false; p.jumps = 1; p.squash = -0.25; this.sfx?.jump(this.at(p.x)); }
      else if (p.jumps < 2) {
        p.vy = JUMP_V * 0.88; p.jumps = 2;
        for (let i = 0; i < 8; i++) this.emit({ x: p.x + PW / 2, y: p.y + PH, vx: (Math.random() - 0.5) * 160, vy: 60 + Math.random() * 60, life: 0.35, size: 3 + Math.random() * 3, color: '#ffffff', g: 0 });
        this.sfx?.jump(this.at(p.x));
      }
    }
    // a short hop if you let go early
    if (!jump && p.vy < -260 && p.jumps === 1) p.vy = lerp(p.vy, -260, Math.min(1, dt * 12));
    p.jumpHeld = !!jump;
    p.vy += GRAVITY * dt;
    const prevFeet = p.y + PH;
    p.x += p.vx * dt; p.y += p.vy * dt;
    // the flower tops are one-way floors: land on them from above, walk off the edge
    let onFlower = false;
    if (this.phase === 2) {
      for (let i = 0; i < FLOWERS.length; i++) {
        const top = this.flowerTop(i);
        if (top === null) continue;
        const fl = FLOWERS[i];
        if (p.x + PW - 10 < fl.x - FLOWER_W / 2 || p.x + 10 > fl.x + FLOWER_W / 2) continue;
        const feet = p.y + PH;
        const standing = p.onGround && Math.abs(prevFeet - top) < 14;
        if ((p.vy >= 0 && prevFeet <= top + 10 && feet >= top) || standing) {
          if (!p.onGround && p.vy > 200) p.squash = 0.22;
          p.y = top - PH; p.vy = 0; p.onGround = true; p.jumps = 0; onFlower = true;
          break;
        }
      }
    }
    if (!onFlower && p.onGround && p.y + PH < GROUND_Y - 1) { p.onGround = false; p.jumps = 1; }
    if (p.y + PH >= GROUND_Y) {
      if (!p.onGround && p.vy > 200) { p.squash = 0.28; for (let i = 0; i < 6; i++) this.emit({ x: p.x + PW / 2 + (Math.random() - 0.5) * 30, y: GROUND_Y, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 60, life: 0.4, size: 3 + Math.random() * 2, color: 'rgba(120,86,52,0.8)', g: 300 }); }
      p.y = GROUND_Y - PH; p.vy = 0; p.onGround = true; p.jumps = 0;
    }
    p.x = clamp(p.x, 0, W - PW);
    if (this.phase === 1) p.x = Math.min(p.x, 640 + this.lz.x - PW); // the lizard's rock is a wall
    p.squash = lerp(p.squash, 0, Math.min(1, dt * 10));
    if (p.onGround && Math.abs(p.vx) > 40) p.run += dt * Math.abs(p.vx) / 30;
    if (p.inv > 0) p.inv -= dt;
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    p.healFlash = Math.max(0, p.healFlash - dt);
    p.cool -= dt;
    p.muzzle = Math.max(0, p.muzzle - dt);
    if (shoot && p.cool <= 0 && (this.mode === 'fight' || this.mode === 'intro')) { p.cool = SHOOT_EVERY; this.fire(); }
  }

  /** Metal Mechanics' blaster: dead straight the way you face, flecks and a breath of smoke. */
  private fire() {
    const p = this.p;
    const mx = p.dir > 0 ? p.x + PW + 4 : p.x - 4;
    const my = p.y + PH * 0.42;
    this.bolts.push({ x: mx, y: my, vx: BOLT_SPEED * p.dir, vy: 0, life: 2 });
    p.muzzle = 0.07;
    this.sfx?.pew(this.at(mx));
    for (let i = 0; i < 4; i++) {
      this.emit({ x: mx, y: my, vx: p.dir * (150 + Math.random() * 200), vy: (Math.random() - 0.5) * 140, life: 0.1 + Math.random() * 0.1, size: 1.4, g: 300, color: '#d4ff7a', glow: true });
    }
    this.emit({ x: mx, y: my, vx: p.dir * 30, vy: -25, life: 0.5, size: 4, g: -40, color: 'rgba(200,220,190,0.25)', grow: true });
  }

  private updateBolts(dt: number) {
    const tg = this.mode === 'fight' ? this.target() : null;
    for (const b of this.bolts) {
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > GROUND_Y + 10) { b.life = 0; continue; }
      if (this.hammerHit(b)) continue;
      if (this.beeHit(b)) continue;
      if (!tg) continue;
      if (this.boltHits(b)) {
        b.life = 0;
        this.damage(BOLT_DMG);
        if (this.phase === 0) this.sfx?.tink(this.at(b.x)); else this.sfx?.bonk(this.at(b.x), 0.6);
        for (let i = 0; i < 6; i++) this.emit({ x: b.x, y: b.y, vx: -b.vx * 0.15 + (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, life: 0.25, size: 2 + Math.random() * 2, color: this.phase === 0 ? '#e8eef6' : '#fff27a', g: 300, glow: true });
      }
    }
    this.bolts = this.bolts.filter(b => b.life > 0);
  }

  private boltHits(b: Bolt) {
    if (this.phase === 0) {
      const s = this.sh;
      const bladeTop = s.y - 230 * SH, half = 190 * SH;
      return b.x > s.x - half && b.x < s.x + half && b.y > bladeTop - 70 * SH && b.y < s.y;
    }
    if (this.phase === 1) {
      const hx = 700 + this.lz.x;
      // straight bolts: his head, his body and the rock he grips all take the hit
      return Math.hypot(b.x - hx, b.y - 330) < 50 || (b.x > hx - 60 && b.x < hx + 220 && b.y > 300 && b.y < GROUND_Y);
    }
    return Math.hypot(b.x - this.sf.x, b.y - this.sf.y) < 60 * this.sf.scale;
  }

  // ------------------------------------------------------------ phase 1
  private updateShovel(dt: number) {
    const s = this.sh;
    const k = 1 - this.hp / this.hpMax; // 0 fresh .. 1 nearly broken
    const aimTime = lerp(1.0, 0.65, k);
    const stuckTime = lerp(1.5, 1.0, k);
    s.t -= dt;
    if (s.state === 'hover') {
      s.x = lerp(s.x, W / 2 + Math.sin(this.clock * 1.3) * 60, Math.min(1, dt * 3));
      s.y = lerp(s.y, SH_HOVER + Math.sin(this.clock * 2.2) * 8, Math.min(1, dt * 4));
      s.tilt = Math.sin(this.clock * 1.6) * 0.06;
      if (s.t <= 0) {
        // usually the side you are standing on, so you have to move
        const mine = this.p.x + PW / 2 < W / 2 ? 0 : 1;
        s.side = s.combo > 0 ? 1 - s.side : Math.random() < 0.75 ? mine : 1 - mine;
        // a small shovel aims at you (or near you), not at a whole half of the garden
        const px = this.p.x + PW / 2;
        // Jack: it does not always come for you; sometimes it just slams anywhere
        const wild = s.combo === 0 && Math.random() < 0.35;
        s.tx = wild ? 100 + Math.random() * (W - 200)
          : s.combo > 0 ? clamp(px + (px < W / 2 ? 1 : -1) * 260, 110, W - 110)
          : s.side === mine ? clamp(px + (Math.random() - 0.5) * 60, 100, W - 100)
          : clamp(W - px, 100, W - 100);
        s.state = 'aim'; s.t = aimTime;
        this.sfx?.windup(aimTime, this.at(s.tx));
      }
    } else if (s.state === 'aim') {
      const t = 1 - s.t / aimTime;
      s.x = lerp(s.x, s.tx, Math.min(1, dt * 7));
      s.y = lerp(s.y, SH_LIFT, Math.min(1, dt * 5)); // wind up: lift a little
      s.tilt = Math.sin(this.clock * 50) * 0.05 * t;
      if (s.t <= 0) {
        s.state = 'slam'; s.t = 0.14;
        // Jack: sometimes it sticks in the ground and has to pull itself out
        s.stick = Math.random() < 0.5; s.depth = s.stick ? 34 : 14;
      }
    } else if (s.state === 'slam') {
      const t = 1 - s.t / 0.14;
      s.x = s.tx;
      s.y = lerp(SH_LIFT, GROUND_Y + s.depth, easeIn(clamp(t, 0, 1)));
      s.tilt = 0;
      this.shovelHurts();
      if (s.t <= 0) {
        s.state = 'stuck'; s.t = s.stick ? stuckTime : 0.22; s.y = GROUND_Y + s.depth; s.dirt = 1;
        this.shake = 0.4;
        this.sfx?.stomp(this.at(s.x)); this.sfx?.clank(true, this.at(s.x));
        for (let i = 0; i < 22; i++) {
          const dx = (Math.random() - 0.5) * 190;
          this.emit({ x: s.x + dx, y: GROUND_Y, vx: dx * 0.8 + (Math.random() - 0.5) * 100, vy: -200 - Math.random() * 380, life: 0.8 + Math.random() * 0.5, size: 4 + Math.random() * 6, color: Math.random() < 0.5 ? '#6b4a2e' : '#8a6239', g: 1100, kind: 'chip', rot: Math.random() * 6, spin: (Math.random() - 0.5) * 12 });
        }
        for (let i = 0; i < 10; i++) this.emit({ x: s.x + (Math.random() - 0.5) * 170, y: GROUND_Y - 4, vx: (Math.random() - 0.5) * 60, vy: -30 - Math.random() * 30, life: 1.2, size: 12 + Math.random() * 12, color: 'rgba(160,128,90,0.35)', g: -10, grow: true });
        for (let i = 0; i < 6; i++) this.emit({ x: s.x + (Math.random() - 0.5) * 150, y: GROUND_Y - 2, vx: (Math.random() - 0.5) * 200, vy: -160 - Math.random() * 160, life: 1.2, size: 7, color: '#5fae3e', g: 500, kind: 'leaf', rot: Math.random() * 6, spin: (Math.random() - 0.5) * 8 });
      }
    } else if (s.state === 'stuck') {
      // stuck: it strains, rocking harder and harder, before it tears free
      const strain = s.stick ? clamp(1 - s.t / stuckTime, 0, 1) : 0;
      s.tilt = Math.sin(this.clock * (18 + strain * 30)) * (0.02 + strain * 0.12);
      if (s.stick && Math.random() < strain * 0.3) this.emit({ x: s.x + (Math.random() - 0.5) * 60, y: GROUND_Y, vx: (Math.random() - 0.5) * 120, vy: -80 - Math.random() * 120, life: 0.5, size: 3 + Math.random() * 3, color: '#6b4a2e', g: 1100, kind: 'chip', rot: 0, spin: 8 });
      this.shovelHurts();
      if (s.t <= 0) { s.state = 'pull'; s.t = s.stick ? 0.5 : 0.35; if (s.stick) this.sfx?.creak(this.at(s.x)); }
    } else if (s.state === 'pull') {
      const t = 1 - s.t / (s.stick ? 0.5 : 0.35);
      s.y = lerp(GROUND_Y + s.depth, SH_HOVER, easeOut(clamp(t, 0, 1)));
      s.tilt = Math.sin(t * Math.PI) * (s.stick ? (s.side === 0 ? 0.3 : -0.3) : 0.08);
      if (s.stick && t - dt / 0.5 < 0.02 && t >= 0.02) { this.sfx?.pop(this.at(s.x), 0.6); for (let i = 0; i < 14; i++) this.emit({ x: s.x + (Math.random() - 0.5) * 50, y: GROUND_Y, vx: (Math.random() - 0.5) * 260, vy: -220 - Math.random() * 260, life: 0.8, size: 3 + Math.random() * 4, color: Math.random() < 0.5 ? '#6b4a2e' : '#8a6239', g: 1100, kind: 'chip', rot: 0, spin: 10 }); }
      if (t < 0.3 && Math.random() < 0.6) this.emit({ x: s.x + (Math.random() - 0.5) * 100, y: GROUND_Y, vx: (Math.random() - 0.5) * 160, vy: -200 - Math.random() * 200, life: 0.7, size: 4 + Math.random() * 4, color: '#6b4a2e', g: 1100, kind: 'chip', rot: 0, spin: 8 });
      if (s.t <= 0) {
        // under half health it slams twice in a row, the other side second
        if (k > 0.5 && s.combo === 0) { s.combo = 1; s.state = 'hover'; s.t = 0.12; }
        else { s.combo = 0; s.state = 'hover'; s.t = lerp(1.2, 0.7, k); }
      }
    }
    s.dirt = Math.max(0, s.dirt - dt * 0.15);
  }

  /** Jack: a weird little rogue hammer with feet sprints across, left to right. Jump it. */
  private updateHammer(dt: number) {
    const h = this.hm;
    if (!h.alive) {
      if (this.mode !== 'fight') return;
      h.next -= dt;
      // never while the shovel is coming down, so there is always a way out
      if (h.next <= 0 && this.sh.state === 'hover') {
        h.alive = true; h.x = -150; h.run = 0; h.stepped = 0; h.hp = HAMMER_HP; h.dead = 0; h.flash = 0; h.throwT = -1; h.thrown = false;
        this.sfx?.whoosh(this.at(0), 0.3);
      }
      return;
    }
    h.flash = Math.max(0, h.flash - dt);
    if (h.dead > 0) {
      // knocked out: the head flies off, the body stumbles on a few steps and topples
      h.dead += dt;
      const hd = h.head;
      hd.vy += 1500 * dt; hd.x += hd.vx * dt; hd.y += hd.vy * dt; hd.rot += hd.spin * dt;
      if (hd.y > GROUND_Y - 8) { hd.y = GROUND_Y - 8; hd.vy *= -0.4; hd.vx *= 0.6; hd.spin *= 0.5; if (Math.abs(hd.vy) > 60) this.sfx?.clank(false, this.at(hd.x)); }
      const slow = Math.max(0, 1 - h.dead / 0.6);
      h.x += HAMMER_SPEED * 0.6 * slow * dt;
      h.run += dt * 14 * slow;
      if (h.dead > 2.4) { h.alive = false; h.next = 5 + Math.random() * 5; }
      return;
    }
    h.x += HAMMER_SPEED * dt;
    h.run += dt * HAMMER_SPEED / 15;
    // the throw: timed so the screwdriver leaves his hand right in the middle of the screen
    if (!h.thrown && h.throwT < 0 && h.x >= W / 2 - HAMMER_SPEED * THROW_RELEASE - 5 && this.sd.state === 'none') h.throwT = 0;
    if (h.throwT >= 0) {
      const before = h.throwT;
      h.throwT += dt;
      if (before < THROW_RELEASE && h.throwT >= THROW_RELEASE) {
        h.thrown = true;
        const sd = this.sd;
        sd.state = 'up'; sd.x = h.x + 6; sd.y = GROUND_Y - 24 - 30; sd.vy = -SCREW_UP; sd.t = 0; sd.rot = 0;
        this.sfx?.whoosh(this.at(sd.x), 0.5);
      }
      if (h.throwT >= THROW_T) h.throwT = -1;
    }
    const step = Math.floor(h.run / Math.PI);
    if (step !== h.stepped && h.x > -20 && h.x < W + 20) {
      h.stepped = step;
      this.sfx?.pop(this.at(h.x), 1.6 + (step % 2) * 0.25);
      for (let i = 0; i < 3; i++) this.emit({ x: h.x + (step % 2 ? 6 : -6), y: GROUND_Y - 2, vx: -40 - Math.random() * 60, vy: -30 - Math.random() * 40, life: 0.45, size: 5 + Math.random() * 4, color: 'rgba(150,118,80,0.45)', g: -20, grow: true });
    }
    const p = this.p;
    if (p.x + PW - 10 > h.x - 18 && p.x + 10 < h.x + 18 && p.y + PH > GROUND_Y - 58) this.hurtPlayer(h.x, DMG.hammer);
    if (h.flash > 0 && Math.random() < 0.3) h.x -= 2; // a hit jolts it
    if (h.x > W + 120) { h.alive = false; h.next = 5 + Math.random() * 5; }
  }

  /**
   * The screwdriver never steers: straight up and off the top, a beat out of
   * sight, then it drops straight down from wherever you were standing when it
   * started to fall, under gravity alone.
   */
  private updateScrew(dt: number) {
    const sd = this.sd;
    if (sd.state === 'none') return;
    sd.t += dt;
    if (sd.state === 'up') {
      sd.y += sd.vy * dt; sd.rot += dt * 18;
      if (sd.y < -80) { sd.state = 'hang'; sd.t = 0; }
    } else if (sd.state === 'hang') {
      if (sd.t >= SCREW_HANG) {
        // the only aim it ever takes: where you are at this moment, give or take
        const px = this.p.x + PW / 2;
        sd.x = clamp(px + (Math.random() - 0.5) * 70, 30, W - 30);
        sd.y = -60; sd.vy = 0; sd.state = 'down'; sd.t = 0; sd.rot = Math.PI; // tip first
      }
    } else if (sd.state === 'down') {
      const prevTip = sd.y + 20;
      sd.vy += SCREW_G * dt; sd.y += sd.vy * dt;
      const p = this.p;
      const tipY = sd.y + 20;
      // swept, so a slow frame can not carry it through you
      if (this.mode === 'fight' && sd.x > p.x + 8 && sd.x < p.x + PW - 8 && tipY > p.y + 6 && prevTip - 40 < p.y + PH) {
        this.hurtPlayer(sd.x, DMG.hammer);
        this.sfx?.tink(this.at(sd.x));
        for (let i = 0; i < 8; i++) this.emit({ x: sd.x, y: tipY, vx: (Math.random() - 0.5) * 260, vy: -80 - Math.random() * 200, life: 0.35, size: 2 + Math.random() * 2, color: '#e8eef6', g: 600, glow: true });
        sd.state = 'none';
        return;
      }
      if (tipY >= GROUND_Y + 10) {
        sd.y = GROUND_Y + 10 - 20; sd.state = 'stuck'; sd.t = 0;
        this.sfx?.clank(false, this.at(sd.x));
        for (let i = 0; i < 8; i++) this.emit({ x: sd.x + (Math.random() - 0.5) * 10, y: GROUND_Y, vx: (Math.random() - 0.5) * 180, vy: -120 - Math.random() * 160, life: 0.5, size: 2 + Math.random() * 3, color: Math.random() < 0.5 ? '#6b4a2e' : '#8a6239', g: 900 });
      }
    } else if (sd.state === 'stuck') {
      if (sd.t > 1.6) sd.state = 'none';
    }
  }

  private drawScrew() {
    const sd = this.sd, c = this.ctx;
    if (sd.state === 'none' || sd.state === 'hang') return;
    if (sd.state === 'down') {
      // its shadow on the dirt, growing as it drops
      const k = clamp((sd.y + 60) / (GROUND_Y + 60), 0, 1);
      c.fillStyle = `rgba(0,0,0,${0.08 + k * 0.22})`;
      c.beginPath(); c.ellipse(sd.x, GROUND_Y + 2, 4 + k * 8, 1.5 + k * 2.5, 0, 0, Math.PI * 2); c.fill();
    }
    c.save();
    c.translate(sd.x, sd.y);
    if (sd.state === 'stuck') { c.globalAlpha = 1 - clamp((sd.t - 1.1) / 0.5, 0, 1); c.rotate(Math.PI + Math.sin(sd.t * 30) * 0.08 * Math.max(0, 1 - sd.t * 3)); }
    else c.rotate(sd.rot);
    this.screwdriverShape();
    c.restore();
  }

  /** A screwdriver along local y, handle at -y, flat tip at +y. About 40 px long. */
  private screwdriverShape() {
    const c = this.ctx;
    c.fillStyle = '#c9d1db'; c.fillRect(-1.6, 0, 3.2, 18);
    c.fillStyle = '#e9eef4'; c.fillRect(-0.6, 0, 1, 18);
    c.fillStyle = '#9aa3ad'; c.beginPath(); c.moveTo(-1.6, 18); c.lineTo(1.6, 18); c.lineTo(0.9, 21); c.lineTo(-0.9, 21); c.closePath(); c.fill();
    c.fillStyle = '#e0362a'; c.beginPath(); c.roundRect(-4, -19, 8, 19, 3); c.fill();
    c.fillStyle = '#ffd23a'; c.fillRect(-4, -4, 8, 3);
    c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-1.5, -16); c.lineTo(-1.5, -6); c.moveTo(1.5, -16); c.lineTo(1.5, -6); c.stroke();
  }

  /** A bolt that meets the running hammer stops there and chips at it. */
  private hammerHit(b: Bolt): boolean {
    const h = this.hm;
    if (!h.alive || h.dead > 0 || h.x < 0 || this.phase !== 0) return false;
    if (b.x < h.x - 22 || b.x > h.x + 30 || b.y < GROUND_Y - 62 || b.y > GROUND_Y) return false;
    b.life = 0;
    h.hp -= BOLT_DMG; h.flash = 0.12;
    this.sfx?.tink(this.at(b.x));
    for (let i = 0; i < 6; i++) this.emit({ x: b.x, y: b.y, vx: -b.vx * 0.15 + (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, life: 0.25, size: 2 + Math.random() * 2, color: '#e8eef6', g: 300, glow: true });
    if (h.hp <= 0) {
      h.dead = 0.001; h.throwT = -1;
      h.head = { x: h.x + 6, y: GROUND_Y - 56, vx: (Math.sign(b.vx) || 1) * 160 + 40, vy: -520, rot: -0.12, spin: (Math.sign(b.vx) || 1) * 11 };
      this.score += 50; this.config.onScoreUpdate(this.score);
      this.shake = Math.max(this.shake, 0.25);
      this.sfx?.clank(true, this.at(h.x)); this.sfx?.pop(this.at(h.x), 0.8);
      for (let i = 0; i < 16; i++) this.emit({ x: h.x + 4, y: GROUND_Y - 54, vx: (Math.random() - 0.5) * 320, vy: -100 - Math.random() * 260, life: 0.6, size: 2 + Math.random() * 3, color: i % 2 ? '#ffe27a' : '#ffffff', g: 600, glow: true });
    }
    return true;
  }

  private drawHammer() {
    const h = this.hm, c = this.ctx;
    if (!h.alive) return;
    if (h.x < 0) {
      // a warning at the left edge just before it bursts in
      const a = 0.5 + Math.abs(Math.sin(this.clock * 14)) * 0.5;
      c.save(); c.globalAlpha = a; c.fillStyle = '#ff5a3a';
      c.beginPath(); c.moveTo(10, GROUND_Y - 44); c.lineTo(34, GROUND_Y - 30); c.lineTo(10, GROUND_Y - 16); c.closePath(); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.fillText('!', 17, GROUND_Y - 24);
      c.restore();
      return;
    }
    const ph = h.run;
    const dead = h.dead > 0;
    const bob = dead ? 0 : -Math.abs(Math.sin(ph)) * 4;
    const hipY = GROUND_Y - 24 + bob;
    c.save();
    if (dead) {
      // the headless body tips over forward and fades
      const fall = clamp((h.dead - 0.45) / 0.45, 0, 1);
      c.globalAlpha = 1 - clamp((h.dead - 1.8) / 0.6, 0, 1);
      c.translate(h.x + 12, GROUND_Y); c.rotate(easeIn(fall) * 1.45); c.translate(-(h.x + 12), -GROUND_Y);
    }
    if (h.flash > 0) c.filter = 'brightness(1.8)';
    // shadow
    c.fillStyle = 'rgba(0,0,0,0.2)'; c.beginPath(); c.ellipse(h.x, GROUND_Y + 1, 18, 4, 0, 0, Math.PI * 2); c.fill();
    // two legs, thigh and shin, the far one darker
    const leg = (side: number) => {
      const q = ph + (side > 0 ? 0 : Math.PI);
      const thigh = Math.sin(q) * 0.85;
      const knee = Math.max(0, Math.cos(q)) * 1.3;   // the knee folds as the leg swings through
      const kx = h.x + Math.sin(thigh) * 12, ky = hipY + Math.cos(thigh) * 12;
      const sa = thigh - knee;
      const fx = kx + Math.sin(sa) * 12, fy = Math.min(GROUND_Y - 3, ky + Math.cos(sa) * 12);
      c.strokeStyle = side > 0 ? '#2a2f36' : '#1b1f24'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(h.x, hipY); c.lineTo(kx, ky); c.lineTo(fx, fy); c.stroke();
      // a chunky sneaker, toe tipped with the stride
      c.save(); c.translate(fx, fy); c.rotate(clamp(sa * 0.5, -0.5, 0.6));
      c.fillStyle = side > 0 ? '#e8432f' : '#b8301f'; c.beginPath(); c.ellipse(4, 0, 8, 4.5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.fillRect(-3, 2, 14, 2);
      c.restore();
    };
    leg(-1);
    // the body: the handle, leaning into the run
    c.save();
    c.translate(h.x, hipY);
    c.rotate(0.2 + Math.sin(ph * 2) * 0.03);
    const hg = c.createLinearGradient(-4, 0, 4, 0);
    hg.addColorStop(0, '#9a6a36'); hg.addColorStop(0.5, '#c89154'); hg.addColorStop(1, '#8a5c2c');
    c.fillStyle = hg; c.beginPath(); c.roundRect(-4.5, -26, 9, 30, 4); c.fill();
    c.strokeStyle = '#5e3d1a'; c.lineWidth = 1; c.beginPath(); c.moveTo(-1, -20); c.lineTo(-1, -4); c.stroke();
    // the screwdriver in its loop on his back, until he throws it
    if (!h.thrown && !(h.throwT >= 0 && h.throwT > 0.1)) {
      c.save(); c.translate(-6, -10); c.rotate(-0.35); this.screwdriverShape(); c.restore();
    }
    c.fillStyle = '#3a2a1a'; c.fillRect(-6.5, -10, 4, 3);
    // little arms pumping; the front one does the throw without breaking stride
    for (const side of [-1, 1]) {
      let sw = Math.sin(ph + (side > 0 ? Math.PI : 0)) * 0.9;
      let holding = false;
      if (side > 0 && h.throwT >= 0) {
        const t = h.throwT;
        // reach back to the loop, grab, whip it overhead, then fall back into the run
        const back = -1.9, up = Math.PI + 0.2;
        if (t < 0.1) sw = lerp(sw, back, easeOut(t / 0.1));
        else if (t < THROW_RELEASE) sw = lerp(back, up + 0.25, easeIn((t - 0.1) / (THROW_RELEASE - 0.1)));
        else sw = lerp(up, sw, easeOut((t - THROW_RELEASE) / (THROW_T - THROW_RELEASE)));
        holding = t >= 0.1 && t < THROW_RELEASE;
      }
      const hx = Math.sin(sw) * 9, hy = -16 + Math.cos(sw) * 9;
      c.strokeStyle = '#2a2f36'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, -16); c.lineTo(hx, hy); c.stroke();
      if (holding) { c.save(); c.translate(hx, hy); c.rotate(-sw); c.translate(0, 10); this.screwdriverShape(); c.restore(); }
      c.fillStyle = '#f2f2f2'; c.beginPath(); c.arc(hx, hy, 2.6, 0, Math.PI * 2); c.fill();
    }
    if (dead) {
      // a splintered stump where the head was
      c.fillStyle = '#c89154'; c.beginPath(); c.moveTo(-4.5, -26); c.lineTo(-2, -31); c.lineTo(0, -27); c.lineTo(2.5, -32); c.lineTo(4.5, -26); c.closePath(); c.fill();
      c.restore();
      leg(1);
      c.restore();
      this.drawHammerHead(h.head.x, h.head.y, h.head.rot, true, 1 - clamp((h.dead - 1.8) / 0.6, 0, 1));
      return;
    }
    // the head: a steel hammer head, striking face forward, claw behind
    c.translate(0, -30 + Math.sin(ph * 2) * 1.2);
    c.rotate(-0.12);
    this.hammerHeadShape(false);
    c.restore();
    leg(1);
    c.restore();
  }

  /** The loose head after it is knocked off, tumbling with X eyes. */
  private drawHammerHead(x: number, y: number, rot: number, ko: boolean, alpha: number) {
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.translate(x, y); c.rotate(rot);
    this.hammerHeadShape(ko);
    c.restore();
  }

  private hammerHeadShape(ko: boolean) {
    const c = this.ctx;
    const sg = c.createLinearGradient(0, -12, 0, 12);
    sg.addColorStop(0, '#dfe5ec'); sg.addColorStop(0.5, '#9aa4b0'); sg.addColorStop(1, '#5f6874');
    c.fillStyle = sg;
    c.beginPath(); c.roundRect(-10, -11, 30, 22, 4); c.fill();
    c.fillStyle = '#c4ccd5'; c.beginPath(); c.roundRect(18, -13, 8, 26, 3); c.fill(); // the striking face
    // the claw, curling back
    c.fillStyle = '#7d8793';
    c.beginPath(); c.moveTo(-10, -9); c.quadraticCurveTo(-26, -12, -30, 2); c.lineTo(-24, 0); c.quadraticCurveTo(-20, -4, -10, -2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-10, 3); c.quadraticCurveTo(-24, 4, -28, 14); c.lineTo(-22, 12); c.quadraticCurveTo(-18, 8, -10, 9); c.closePath(); c.fill();
    // a mad little face
    c.strokeStyle = '#111'; c.lineWidth = 2;
    if (ko) {
      c.beginPath();
      for (const ex of [7, 15]) { c.moveTo(ex - 3, -5); c.lineTo(ex + 3, 1); c.moveTo(ex + 3, -5); c.lineTo(ex - 3, 1); }
      c.stroke();
      c.beginPath(); c.ellipse(11, 6, 3, 2, 0, 0, Math.PI * 2); c.stroke();
      return;
    }
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(6, -2, 4.5, 5, 0, 0, Math.PI * 2); c.ellipse(14, -2, 4, 5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#111'; c.beginPath(); c.arc(7.5, -1, 2, 0, Math.PI * 2); c.arc(15.2, -1, 2, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(2, -9); c.lineTo(9, -6); c.moveTo(18, -9); c.lineTo(12, -6); c.stroke();
    c.beginPath(); c.moveTo(6, 6); c.quadraticCurveTo(11, 4, 16, 6); c.stroke();
  }

  private shovelHurts() {
    const s = this.sh, p = this.p;
    const top = s.y - 230 * SH;
    if (p.x + PW - 6 > s.x - 188 * SH && p.x + 6 < s.x + 188 * SH && p.y + PH > top && p.y < s.y) this.hurtPlayer(s.x, DMG.slam);
  }

  // ------------------------------------------------------------ phase 2
  private updateWeed(dt: number) {
    const wd = this.wd;
    wd.t -= dt;
    wd.recoil = Math.max(0, wd.recoil - dt * 5);
    if (wd.state === 'down') {
      if (wd.t <= 0) { wd.state = 'rise'; wd.t = 0.55; this.sfx?.stretch(0.5, this.at(WEED_X)); for (let i = 0; i < 8; i++) this.emit({ x: WEED_X + (Math.random() - 0.5) * 30, y: GROUND_Y, vx: (Math.random() - 0.5) * 160, vy: -100 - Math.random() * 140, life: 0.5, size: 2 + Math.random() * 3, color: '#8a6239', g: 900 }); }
    } else if (wd.state === 'rise') {
      if (wd.t <= 0) { wd.state = 'shoot'; wd.t = 0.35; wd.shots = 0; }
    } else if (wd.state === 'shoot') {
      if (wd.t <= 0) {
        this.spikes.push({ x: WEED_X + 30, life: 6 });
        wd.shots++; wd.recoil = 1;
        this.sfx?.pop(this.at(WEED_X), 1.3);
        wd.t = SPIKE_GAP;
        if (wd.shots >= 3) { wd.state = 'sink'; wd.t = 0.9; }
      }
    } else if (wd.state === 'sink') {
      if (wd.t <= 0) { wd.state = 'down'; wd.t = 6 + Math.random() * 4; }
    }
  }

  /** How far out of the ground the weed is, 0 to 1. */
  private weedUp() {
    const wd = this.wd;
    if (wd.state === 'rise') return easeOut(1 - wd.t / 0.55);
    if (wd.state === 'shoot') return 1;
    if (wd.state === 'sink') return wd.t > 0.45 ? 1 : easeIn(wd.t / 0.45);
    return 0;
  }

  private updateSpikes(dt: number) {
    const p = this.p;
    const wall = this.phase === 1 ? 640 + this.lz.x : W + 40;
    for (const s of this.spikes) {
      s.x += SPIKE_SPEED * dt; s.life -= dt;
      if (s.x > wall - 6) {
        s.life = 0; this.sfx?.tink(this.at(s.x));
        for (let i = 0; i < 5; i++) this.emit({ x: s.x, y: SPIKE_Y, vx: -60 - Math.random() * 120, vy: -60 - Math.random() * 140, life: 0.35, size: 2 + Math.random() * 2, color: '#7c8a3a', g: 800 });
        continue;
      }
      if (this.mode === 'fight' && s.x + 14 > p.x + 8 && s.x - 14 < p.x + PW - 8 && SPIKE_Y + 6 > p.y && SPIKE_Y - 6 < p.y + PH) {
        s.life = 0;
        this.hurtPlayer(s.x, DMG.spike);
      }
    }
    this.spikes = this.spikes.filter(s => s.life > 0);
  }

  private drawWeed() {
    const c = this.ctx, up = this.weedUp(), wd = this.wd;
    const x = WEED_X, g = GROUND_Y;
    c.save();
    // the tuft that always shows, so you know it is there
    c.fillStyle = '#3f8a30';
    for (const [dx, h, a] of [[-12, 16, -0.5], [0, 20, 0], [12, 15, 0.5]] as const) {
      c.save(); c.translate(x + dx, g + 2); c.rotate(a + Math.sin(this.clock * 3 + dx) * 0.08);
      c.beginPath(); c.moveTo(-4, 0); c.quadraticCurveTo(-5, -h * 0.6, 0, -h); c.quadraticCurveTo(5, -h * 0.6, 4, 0); c.fill(); c.restore();
    }
    if (up > 0.01) {
      const h = WEED_H * up;
      const sway = Math.sin(this.clock * 4) * 3 * up - wd.recoil * 6;
      // a jagged stem with leaves
      c.strokeStyle = '#4b8f2c'; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, g); c.quadraticCurveTo(x - 6, g - h * 0.5, x + sway, g - h); c.stroke();
      c.fillStyle = '#5aa53a';
      for (const [k, side] of [[0.35, -1], [0.55, 1], [0.75, -1]] as const) {
        if (up < k) continue;
        const lx = x + sway * k - 3 * side, ly = g - h * k;
        c.save(); c.translate(lx, ly); c.rotate(side * 0.9 + Math.sin(this.clock * 5 + k * 9) * 0.1);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(side * 8, -6); c.lineTo(side * 14, -2); c.lineTo(side * 20, -9); c.lineTo(side * 22, 0); c.lineTo(side * 12, 5); c.closePath(); c.fill(); c.restore();
      }
      // the head: a spiky pod with an angry face, aiming right
      const hx = x + sway, hy = g - h;
      c.save(); c.translate(hx, hy); c.scale(up, up); c.rotate(-0.15 - wd.recoil * 0.25);
      c.fillStyle = '#5e1d5c';
      for (let i = 0; i < 9; i++) { const a = -Math.PI * 0.95 + (i / 8) * Math.PI * 1.3; c.beginPath(); c.moveTo(Math.cos(a - 0.18) * 13, Math.sin(a - 0.18) * 13); c.lineTo(Math.cos(a) * 23, Math.sin(a) * 23); c.lineTo(Math.cos(a + 0.18) * 13, Math.sin(a + 0.18) * 13); c.fill(); }
      const pg = c.createRadialGradient(-4, -5, 2, 0, 0, 17);
      pg.addColorStop(0, '#e08ad8'); pg.addColorStop(1, '#8a2e86');  // a thistle head, so it reads against the leaves
      c.fillStyle = pg; c.beginPath(); c.arc(0, 0, 16, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(3, -4, 4, 4.5, 0, 0, Math.PI * 2); c.ellipse(11, -4, 3.5, 4.5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#111'; c.beginPath(); c.arc(4.5, -3.5, 2, 0, Math.PI * 2); c.arc(12, -3.5, 2, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#111'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -10); c.lineTo(7, -7); c.moveTo(15, -10); c.lineTo(9, -7); c.stroke();
      // the mouth it spits from, wider as it fires
      c.fillStyle = '#3a1a12'; c.beginPath(); c.ellipse(13, 6, 3 + wd.recoil * 3, 2 + wd.recoil * 3, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.restore();
  }

  private drawSpikes() {
    const c = this.ctx;
    for (const s of this.spikes) {
      c.save(); c.translate(s.x, SPIKE_Y); c.scale(1.35, 1.35);
      c.fillStyle = 'rgba(0,0,0,0.15)'; c.beginPath(); c.ellipse(0, GROUND_Y - SPIKE_Y + 2, 12, 3, 0, 0, Math.PI * 2); c.fill();
      // a thorn: thick at the back, needle point forward
      const g = c.createLinearGradient(-16, 0, 16, 0);
      g.addColorStop(0, '#5e1d5c'); g.addColorStop(1, '#e8c86a');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(-16, -6); c.quadraticCurveTo(0, -5, 17, 0); c.quadraticCurveTo(0, 5, -16, 6); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(-12, -3); c.lineTo(10, -0.5); c.stroke();
      c.restore();
    }
  }

  private mouth() { return { x: 664 + this.lz.x, y: 338 }; }

  private updateFlies(dt: number) {
    const lz = this.lz;
    for (const f of this.flies) {
      if (f.eaten) continue;
      if (f.stuck) { f.x = lz.tip.x + Math.sin(f.seed) * 6; f.y = lz.tip.y + Math.cos(f.seed) * 6; continue; }
      let tx: number, ty: number;
      if (lz.path && (lz.state === 'gather' || lz.state === 'trace' || lz.state === 'reach' || lz.state === 'tongue')) {
        const prog = lz.state === 'gather' ? 0 : lz.state === 'trace' ? lz.u : 1;
        const q = pathAt(lz.path, f.off + prog);
        tx = q.x; ty = q.y;
        const follow = lz.state === 'gather' ? 5 : 30;
        f.x = lerp(f.x, tx, Math.min(1, dt * follow));
        f.y = lerp(f.y, ty, Math.min(1, dt * follow));
        if (lz.state === 'reach' || lz.state === 'tongue') { f.x += Math.sin(this.clock * 30 + f.seed) * 0.8; f.y += Math.cos(this.clock * 27 + f.seed) * 0.8; }
      } else {
        // just buzzing about in the sky
        tx = 200 + ((f.seed * 97) % 400) + Math.sin(this.clock * 0.9 + f.seed) * 140;
        ty = 120 + Math.sin(this.clock * 1.4 + f.seed * 3) * 70;
        f.vx = lerp(f.vx, (tx - f.x) * 1.6, Math.min(1, dt * 3));
        f.vy = lerp(f.vy, (ty - f.y) * 1.6, Math.min(1, dt * 3));
        f.x += f.vx * dt + Math.sin(this.clock * 23 + f.seed) * 1.2;
        f.y += f.vy * dt + Math.cos(this.clock * 19 + f.seed) * 1.2;
      }
    }
  }

  private updateLizard(dt: number) {
    const lz = this.lz;
    const k = 1 - this.hp / this.hpMax;
    const traceT = lerp(1.5, 1.0, k), tongueT = lerp(1.25, 0.85, k);
    lz.t -= dt;
    lz.chew = Math.max(0, lz.chew - dt);
    const m = this.mouth();
    if (lz.state === 'rest') {
      lz.mouth = lerp(lz.mouth, 0, Math.min(1, dt * 8));
      if (lz.t <= 0) {
        if (this.flies.every(f => f.eaten)) this.spawnFlies();
        const kinds: Path['kind'][] = ['triangle', 'circle', 'square'];
        const kind = kinds[Math.floor(Math.random() * 3)];
        const size = 190 + Math.random() * 50;
        // put an edge right where you stand, so you have to move
        const px = this.p.x + PW / 2;
        let cx = px + (Math.random() < 0.5 ? -1 : 1) * size * (kind === 'triangle' ? 0.3 : 0.5);
        cx = clamp(cx, size / 2 + 20, 610 - size / 2);
        lz.path = makePath(kind, cx, GROUND_Y - 22, size);
        this.flies.forEach((f, i) => { f.off = i / this.flies.length; f.eaten = false; f.stuck = false; });
        lz.state = 'gather'; lz.t = 0.9; lz.u = 0;
      }
    } else if (lz.state === 'gather') {
      if (lz.t <= 0) { lz.state = 'trace'; lz.t = traceT; this.sfx?.sparkle(this.at(lz.path?.pts[0].x ?? W / 2)); }
    } else if (lz.state === 'trace') {
      lz.u = 1 - lz.t / traceT;
      if (lz.t <= 0) { lz.state = 'reach'; lz.t = 0.2; lz.u = 0; this.sfx?.stretch(0.9, this.at(m.x)); }
    } else if (lz.state === 'reach') {
      const t = 1 - lz.t / 0.2;
      lz.mouth = lerp(lz.mouth, 1, Math.min(1, dt * 20));
      const p0 = pathAt(lz.path!, 0);
      lz.tip = { x: lerp(m.x, p0.x, easeOut(t)), y: lerp(m.y, p0.y, easeOut(t)) };
      this.tongueHurts();
      if (lz.t <= 0) { lz.state = 'tongue'; lz.t = tongueT; }
    } else if (lz.state === 'tongue') {
      const prev = lz.u;
      lz.u = clamp(1 - lz.t / tongueT, 0, 1);
      lz.tip = pathAt(lz.path!, lz.u);
      for (const f of this.flies) {
        if (f.eaten || f.stuck) continue;
        const fu = f.off; // they hover where the trace left them (a full lap later)
        if (fu > prev - 1e-6 && fu <= lz.u + 1e-6) { f.stuck = true; this.sfx?.pop(this.at(f.x), 1.4); }
      }
      if (Math.random() < 0.5) this.emit({ x: lz.tip.x, y: lz.tip.y, vx: (Math.random() - 0.5) * 40, vy: 20, life: 0.3, size: 2, color: 'rgba(255,170,200,0.8)', g: 300 });
      this.tongueHurts();
      if (lz.t <= 0) { lz.state = 'retract'; lz.t = 0.32; this.sfx?.whoosh(this.at(lz.tip.x), 0.3); }
    } else if (lz.state === 'retract') {
      const t = 1 - lz.t / 0.32;
      const end = pathAt(lz.path!, 1);
      lz.tip = { x: lerp(end.x, m.x, easeIn(t)), y: lerp(end.y, m.y, easeIn(t)) };
      if (lz.t <= 0) {
        for (const f of this.flies) if (f.stuck) { f.stuck = false; f.eaten = true; }
        lz.state = 'gulp'; lz.t = 0.7; lz.chew = 0.7; lz.mouth = 0;
        this.sfx?.squash(this.at(m.x));
      }
    } else if (lz.state === 'gulp') {
      if (lz.t <= 0) {
        // at 100 HP or less he goes again at once (Jack, Dec 22)
        if (this.hp <= 100 && lz.combo === 0) { lz.combo = 1; lz.state = 'rest'; lz.t = 0.15; this.spawnFlies(); this.flies.forEach(f => { f.x = 300 + Math.random() * 200; f.y = 100 + Math.random() * 80; }); }
        else { lz.combo = 0; lz.state = 'rest'; lz.t = lerp(1.2, 0.7, k); lz.path = null; }
      }
    }
    const tg = lz.state === 'reach' || lz.state === 'tongue' || lz.state === 'retract' ? lz.tip : this.flies.find(f => !f.eaten) ?? { x: this.p.x, y: this.p.y };
    lz.look.x = lerp(lz.look.x, tg.x, Math.min(1, dt * 10));
    lz.look.y = lerp(lz.look.y, tg.y, Math.min(1, dt * 10));
  }

  /** The tongue's sticky tip, and the stretch just behind it, sting. */
  private tongueHurts() {
    const lz = this.lz, p = this.p;
    const near = (x: number, y: number, r: number) => {
      const cx = clamp(x, p.x + 6, p.x + PW - 6), cy = clamp(y, p.y + 4, p.y + PH);
      return Math.hypot(x - cx, y - cy) < r;
    };
    if (near(lz.tip.x, lz.tip.y, 16)) { this.hurtPlayer(lz.tip.x, DMG.tongue); return; }
    if (lz.state === 'tongue' && lz.path) {
      const back = 110 / lz.path.len;
      for (let i = 1; i <= 6; i++) {
        const u = lz.u - (back * i) / 6;
        if (u < 0) break;
        const q = pathAt(lz.path, u);
        if (near(q.x, q.y, 8)) { this.hurtPlayer(q.x, DMG.tongue); return; }
      }
    }
  }

  // ------------------------------------------------------------ phase 3
  private updateSuperFly(dt: number) {
    const f = this.sf;
    const k = 1 - this.hp / this.hpMax;
    const away = this.bee.state !== 'none';
    if (!away) f.path += dt * lerp(0.55, 0.85, k);
    // a lazy figure eight over the garden, dipping lower now and then
    let tx = 450 + Math.sin(f.path) * 300;
    // low enough that a jump (or a double jump) lines a straight bolt up with it
    let ty = 245 + Math.sin(f.path * 2) * 60 + Math.max(0, Math.sin(f.path * 0.5)) * 80;
    // Jack: now and then the fly flutters off the top of the screen and a bee takes over
    if (away) { tx = this.bee.side > 0 ? -160 : W + 160; ty = -140 + Math.sin(this.clock * 9) * 20; }
    else {
      this.bee.next -= dt;
      if (this.bee.next <= 0) {
        this.bee.next = 7 + Math.random() * 4;
        if (Math.random() < BEE_CHANCE && f.wind <= 0) this.startBee();
      }
    }
    const prevX = f.x;
    f.x = lerp(f.x, tx, Math.min(1, dt * 3));
    f.y = lerp(f.y, ty, Math.min(1, dt * 3));
    const dx = this.p.x + PW / 2 - f.x;
    f.dir = Math.abs(dx) > 30 ? Math.sign(dx) : f.dir;
    void prevX;
    f.recoil = Math.max(0, f.recoil - dt * 4);
    f.glow = 0.6 + Math.sin(this.clock * 5) * 0.2;
    if (away) { f.wind = 0; f.t = Math.max(f.t, 1.4); return; }
    f.t -= dt;
    if (f.wind > 0) {
      f.wind -= dt;
      if (f.wind <= 0) this.spit();
    } else if (f.t <= 0) {
      f.wind = 0.38;
      this.sfx?.windup(0.38, this.at(f.x));
      if (k > 0.65 && f.volley === 0) { f.volley = 1; f.t = 0.5; }
      else { f.volley = 0; f.t = lerp(1.35, 0.8, k); }
    }
    // touching it hurts too
    const p = this.p;
    if (Math.hypot(p.x + PW / 2 - f.x, p.y + PH / 2 - f.y) < 48 * f.scale + 22) this.hurtPlayer(f.x, DMG.fly);
  }

  /** Three triangles, each in its own random direction, dead straight. */
  /** How far a flower has grown, 0 to 1 (eased with a little overshoot). */
  private flowerGrow(i: number): number {
    const t = clamp((this.flowerT - FLOWERS[i].grow) / FLOWER_GROW, 0, 1);
    return t < 1 ? 1 - Math.pow(1 - t, 3) + Math.sin(t * Math.PI) * 0.08 : 1;
  }

  /** The flower's standing height, or null until it is tall enough to stand on. */
  private flowerTop(i: number): number | null {
    const g = this.flowerGrow(i);
    if (g < 0.5) return null;
    return GROUND_Y - this.flowerH(i) * g - 6;
  }

  /** A flower's full height; the bobbing one rises and sinks on its own clock. */
  private flowerH(i: number): number {
    const fl = FLOWERS[i];
    return fl.h + (fl.bob ? Math.sin(this.flowerT * FLOWER_BOB) * fl.bob : 0);
  }

  private drawFlowers() {
    const c = this.ctx;
    for (let i = 0; i < FLOWERS.length; i++) {
      const fl = FLOWERS[i];
      const g = this.flowerGrow(i);
      if (g <= 0) continue;
      const top = GROUND_Y - this.flowerH(i) * g;
      const sway = Math.sin(this.clock * 1.6 + i * 2) * 3 * g;
      c.save();
      // a mound of fresh soil
      c.fillStyle = '#6b4a2b'; c.beginPath(); c.ellipse(fl.x, GROUND_Y, 22, 7, 0, Math.PI, 0); c.fill();
      // the stem
      c.strokeStyle = '#2f8a2a'; c.lineWidth = 9; c.lineCap = 'round';
      c.beginPath(); c.moveTo(fl.x, GROUND_Y); c.quadraticCurveTo(fl.x - 14, (GROUND_Y + top) / 2, fl.x + sway, top + 6); c.stroke();
      c.strokeStyle = '#4fb33f'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(fl.x + 2, GROUND_Y); c.quadraticCurveTo(fl.x - 11, (GROUND_Y + top) / 2, fl.x + sway + 2, top + 6); c.stroke();
      // two leaves that unfold as it grows
      const ly = GROUND_Y - this.flowerH(i) * g * 0.4;
      for (const side of [-1, 1]) {
        c.save(); c.translate(fl.x - 6, ly + side * 10); c.rotate(side * (0.5 + (1 - g) * 0.8)); c.scale(side * g, g);
        c.fillStyle = '#3d9e34'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(22, -16, 44, 0); c.quadraticCurveTo(22, 12, 0, 0); c.fill();
        c.strokeStyle = '#2a7524'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(2, 0); c.lineTo(40, 0); c.stroke();
        c.restore();
      }
      // the bloom: a wide flat head you can stand on
      c.translate(fl.x + sway, top);
      const s = Math.min(1, g * 1.1);
      c.scale(s, s);
      c.fillStyle = 'rgba(0,0,0,0.15)'; c.beginPath(); c.ellipse(0, 10, FLOWER_W / 2, 7, 0, 0, Math.PI * 2); c.fill();
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        c.save(); c.translate(Math.cos(a) * 30, Math.sin(a) * 7); c.rotate(a);
        c.fillStyle = fl.petal; c.beginPath(); c.ellipse(0, 0, 20, 9, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1; c.stroke();
        c.restore();
      }
      c.fillStyle = '#ffd23a'; c.beginPath(); c.ellipse(0, 0, 22, 7, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e0a420'; for (let k = 0; k < 7; k++) { c.beginPath(); c.arc(-14 + k * 4.6, (k % 2) * 3 - 1, 1.6, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
  }

  private spit() {
    const f = this.sf;
    // Jack: always all three, one straight up, one down right, one down left
    const angles = [-Math.PI / 2, Math.PI / 4, Math.PI * 3 / 4];
    const mx = f.x + f.dir * 30 * f.scale, my = f.y + 10 * f.scale;
    for (const a of angles) {
      const sp = 270;
      this.tris.push({ x: mx, y: my, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, spin: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 3), age: 0 });
    }
    f.recoil = 1;
    this.sfx?.splat(0.7, this.at(mx));
    for (let i = 0; i < 10; i++) this.emit({ x: mx, y: my, vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220, life: 0.35, size: 3, color: '#c8ff6a', g: 0, glow: true });
  }

  private updateTris(dt: number) {
    const p = this.p;
    for (const t of this.tris) {
      t.age += dt;
      t.x += t.vx * dt; t.y += t.vy * dt; t.rot += t.spin * dt;
      if (Math.random() < 0.5) this.emit({ x: t.x, y: t.y, vx: -t.vx * 0.1, vy: -t.vy * 0.1, life: 0.3, size: 3, color: t.bee ? 'rgba(255,200,60,0.8)' : 'rgba(170,255,90,0.8)', g: 0, glow: true });
      const cx = clamp(t.x, p.x + 6, p.x + PW - 6), cy = clamp(t.y, p.y + 4, p.y + PH);
      if (Math.hypot(t.x - cx, t.y - cy) < 13) { this.hurtPlayer(t.x, DMG.triangle); t.age = 99; }
    }
    this.tris = this.tris.filter(t => t.age < 99 && t.x > -40 && t.x < W + 40 && t.y > -40 && t.y < H + 40);
  }

  // ------------------------------------------------------------ deaths
  private updateDeath(dt: number) {
    const k = this.modeT;
    if (this.phase === 0) {
      // the handle snaps, the blade drops and splits
      const s = this.sh;
      if (k - dt < 0.01) { s.y = Math.min(s.y, 300); }
      if (k < 0.7) { s.tilt = Math.sin(k * 60) * 0.06; if (Math.random() < 0.5) this.emit({ x: s.x + (Math.random() - 0.5) * 200, y: s.y - 120 + (Math.random() - 0.5) * 120, vx: (Math.random() - 0.5) * 200, vy: -100, life: 0.4, size: 3, color: '#ffffff', g: 400, glow: true }); }
      if (k - dt < 0.7 && k >= 0.7) {
        this.sfx?.shatter(this.at(s.x)); this.shake = 0.6;
        for (let i = 0; i < 24; i++) this.emit({ x: s.x + (Math.random() - 0.5) * 30, y: s.y - 150 + Math.random() * 20, vx: (Math.random() - 0.5) * 300, vy: -200 - Math.random() * 300, life: 1.2, size: 3 + Math.random() * 4, color: '#a5753f', g: 1100, kind: 'chip', rot: 0, spin: 10 });
      }
      if (k - dt < 1.5 && k >= 1.5) { this.sfx?.stomp(this.at(s.x)); this.shake = 0.5; for (let i = 0; i < 30; i++) this.emit({ x: s.x + (Math.random() - 0.5) * 170, y: GROUND_Y, vx: (Math.random() - 0.5) * 300, vy: -150 - Math.random() * 250, life: 1, size: 4 + Math.random() * 5, color: '#6b4a2e', g: 1100, kind: 'chip', rot: 0, spin: 9 }); }
      if (k > 3.2) this.nextPhase();
    } else if (this.phase === 1) {
      if (k - dt < 0.4 && k >= 0.4) this.sfx?.dizzy(this.at(700));
      if (k > 3.2) this.nextPhase();
      if (k > 1.6) this.lz.x = lerp(0, 320, easeIn(clamp((k - 1.6) / 1.2, 0, 1)));
      if (Math.random() < 0.2) this.emit({ x: 700 + this.lz.x, y: 280, vx: (Math.random() - 0.5) * 60, vy: -60, life: 0.8, size: 4, color: '#fff27a', g: -20, glow: true });
    } else {
      const f = this.sf;
      if (k < 1.6) {
        f.scale = lerp(1, 0.12, easeIn(clamp(k / 1.6, 0, 1)));
        f.x += Math.sin(k * 40) * 3; f.y += Math.cos(k * 33) * 2 + dt * 20;
        if (Math.random() < 0.7) this.emit({ x: f.x + (Math.random() - 0.5) * 80 * f.scale, y: f.y + (Math.random() - 0.5) * 80 * f.scale, vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, life: 0.6, size: 4, color: '#c8ff6a', g: 0, glow: true });
      }
      if (k - dt < 1.6 && k >= 1.6) { this.sfx?.pop(this.at(f.x), 0.7); this.sfx?.dizzy(this.at(f.x)); this.shake = 0.5; for (let i = 0; i < 50; i++) { const a = (i / 50) * Math.PI * 2; this.emit({ x: f.x, y: f.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, life: 0.7, size: 4, color: i % 2 ? '#c8ff6a' : '#ffffff', g: 0, glow: true }); } }
      if (k > 1.6) { f.scale = 0.12; f.x += dt * 160; f.y = lerp(f.y, 120, dt) + Math.sin(k * 18) * 2; f.glow = 0; }
      if (k > 3.6 && this.mode === 'dying') {
        this.mode = 'won'; this.modeT = 0;
        this.sfx?.fanfare();
        window.setTimeout(() => { this.stop(); this.config.onVictory(); }, 1800);
      }
    }
  }

  private nextPhase() {
    this.p.hp = Math.min(PLAYER_MAX_HP, this.p.hp + PHASE_HEAL);
    this.p.healFlash = 1.2;
    this.config.onPlayerHit(this.p.hp);
    this.startPhase(this.phase + 1, false);
  }

  // ---------------------------------------------------------------- render
  /** Advance each creature's stride from how far it moved since the last frame. */
  private stepGait() {
    const g = this.gait;
    const dt = g.t < 0 ? 0 : clamp(this.clock - g.t, 0, 0.1);
    g.t = this.clock;
    const track = (x: number, prev: number, v: number) => {
      const nv = dt > 0 ? (x - prev) / dt : 0;
      return lerp(v, nv, Math.min(1, dt * 10));
    };
    g.shV = track(this.sh.x, g.shX, g.shV); g.shX = this.sh.x;
    g.lzV = track(this.lz.x, g.lzX, g.lzV); g.lzX = this.lz.x;
    g.sfV = track(this.sf.x, g.sfX, g.sfV); g.sfX = this.sf.x;
    // a slow stroll in place even when still, faster with speed
    g.sh += dt * (4 + Math.min(14, Math.abs(g.shV) / 25));
    g.lz += dt * (Math.abs(g.lzV) > 15 ? 6 + Math.min(12, Math.abs(g.lzV) / 30) : 0);
    g.sf += dt * (6 + Math.min(18, Math.abs(g.sfV) / 20));
  }

  /** A cartoon leg: thigh and shin from the hip, and a boot. `dir` is which way the toe points. */
  private drawLeg(hx: number, hy: number, len: number, phase: number, tuck: number, dir: number, color: string, boot: string, width: number) {
    const c = this.ctx;
    const a = Math.sin(phase) * 0.6 * (1 - tuck) + dir * tuck * 1.2;
    const bend = (Math.max(0, Math.cos(phase)) * 0.9 * (1 - tuck) + tuck * 2.2) * dir;
    const kx = hx + Math.sin(a) * len * 0.5, ky = hy + Math.cos(a) * len * 0.5;
    const b = a - bend;
    const fx = kx + Math.sin(b) * len * 0.5, fy = ky + Math.cos(b) * len * 0.5;
    c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(hx, hy); c.lineTo(kx, ky); c.lineTo(fx, fy); c.stroke();
    c.fillStyle = boot;
    c.beginPath(); c.ellipse(fx + dir * width * 0.6, fy + width * 0.2, width * 1.25, width * 0.7, 0, 0, Math.PI * 2); c.fill();
    c.lineCap = 'butt'; c.lineJoin = 'miter';
  }

  private render() {
    const c = this.ctx;
    this.stepGait();
    c.save();
    if (this.shake > 0) c.translate((Math.random() - 0.5) * this.shake * 18, (Math.random() - 0.5) * this.shake * 18);
    this.drawScenery();
    if (this.phase === 0) this.drawShovelZone();
    if (this.phase === 1) this.drawLizardShape();
    if (this.phase === 2) { this.drawFertilizer(); this.drawFlowers(); }
    // particles under the cast
    this.drawParticles(false);
    if (this.phase === 0) { this.drawShovel(); this.drawHammer(); this.drawScrew(); }
    if (this.phase === 1) { this.drawLizard(); this.drawWeed(); this.drawTongue(); this.drawFlies(); }
    this.drawSpikes();
    this.drawPlayer();
    if (this.phase === 2) { this.drawSuperFly(); this.drawBee(); }
    this.drawTris();
    this.drawBolts();
    this.drawParticles(true);
    this.drawForeground();
    c.restore();
    this.drawHud();
  }

  /** The garden, painted once: sky, hills, a hedge, the fence, sunflowers, veg rows. */
  private drawScenery() {
    const c = this.ctx;
    if (!this.scenery) {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const g = cv.getContext('2d')!;
      const sky = g.createLinearGradient(0, 0, 0, GROUND_Y);
      sky.addColorStop(0, '#7cc7f5'); sky.addColorStop(0.65, '#bfe6fb'); sky.addColorStop(1, '#fff1cf');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      // sun
      const sun = g.createRadialGradient(140, 90, 10, 140, 90, 120);
      sun.addColorStop(0, 'rgba(255,250,210,1)'); sun.addColorStop(0.3, 'rgba(255,236,150,0.8)'); sun.addColorStop(1, 'rgba(255,236,150,0)');
      g.fillStyle = sun; g.fillRect(0, 0, 300, 240);
      // far hills
      g.fillStyle = '#9fd38a';
      g.beginPath(); g.moveTo(0, 330);
      for (let x = 0; x <= W; x += 30) g.lineTo(x, 320 - Math.sin(x * 0.008) * 34 - Math.sin(x * 0.021 + 1) * 14);
      g.lineTo(W, GROUND_Y); g.lineTo(0, GROUND_Y); g.fill();
      g.fillStyle = '#7fbf6a';
      g.beginPath(); g.moveTo(0, 360);
      for (let x = 0; x <= W; x += 30) g.lineTo(x, 352 - Math.sin(x * 0.012 + 2) * 22);
      g.lineTo(W, GROUND_Y); g.lineTo(0, GROUND_Y); g.fill();
      // hedge
      for (let x = -20; x < W + 20; x += 34) {
        g.fillStyle = x % 68 === 0 ? '#3f8f3a' : '#4a9c42';
        g.beginPath(); g.arc(x, 372 + Math.sin(x) * 4, 30, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#3f8f3a'; g.fillRect(0, 372, W, 30);
      // picket fence
      for (let x = 6; x < W; x += 30) {
        g.fillStyle = '#fbf5e6';
        g.beginPath(); g.moveTo(x, 430); g.lineTo(x, 372); g.lineTo(x + 9, 362); g.lineTo(x + 18, 372); g.lineTo(x + 18, 430); g.fill();
        g.strokeStyle = 'rgba(120,100,70,0.35)'; g.lineWidth = 1.2; g.stroke();
      }
      g.fillStyle = '#efe6cf'; g.fillRect(0, 384, W, 8); g.fillRect(0, 414, W, 8);
      // the soil and the veg rows in it
      const soil = g.createLinearGradient(0, GROUND_Y, 0, H);
      soil.addColorStop(0, '#7a5434'); soil.addColorStop(1, '#4a311d');
      g.fillStyle = soil; g.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(40,24,12,0.35)' : 'rgba(150,110,70,0.3)';
        g.beginPath(); g.ellipse(Math.random() * W, GROUND_Y + 8 + Math.random() * 90, 2 + Math.random() * 4, 1 + Math.random() * 2, 0, 0, Math.PI * 2); g.fill();
      }
      for (const ry of [482, 516]) {
        g.fillStyle = 'rgba(40,24,12,0.35)'; g.fillRect(0, ry + 6, W, 4);
        for (let x = 20 + (ry % 40); x < W; x += 46) {
          g.strokeStyle = '#3e8a2f'; g.lineWidth = 2.5;
          g.beginPath(); g.moveTo(x, ry + 6); g.quadraticCurveTo(x - 8, ry - 4, x - 12, ry - 8); g.stroke();
          g.beginPath(); g.moveTo(x, ry + 6); g.quadraticCurveTo(x + 8, ry - 4, x + 12, ry - 9); g.stroke();
          g.fillStyle = '#58b043';
          g.beginPath(); g.ellipse(x - 12, ry - 8, 6, 3, -0.6, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.ellipse(x + 12, ry - 9, 6, 3, 0.6, 0, Math.PI * 2); g.fill();
        }
      }
      // grass lip on the soil
      g.fillStyle = '#5fb84a'; g.fillRect(0, GROUND_Y - 4, W, 8);
      for (let x = 0; x < W; x += 6) { g.fillStyle = x % 12 ? '#6cc653' : '#4fa63c'; g.beginPath(); g.moveTo(x, GROUND_Y + 2); g.lineTo(x + 3, GROUND_Y - 8 - (x * 7) % 6); g.lineTo(x + 6, GROUND_Y + 2); g.fill(); }
      this.scenery = cv;
    }
    c.drawImage(this.scenery, 0, 0);
    // drifting clouds
    for (let i = 0; i < 4; i++) {
      const x = ((i * 260 + this.clock * (8 + i * 3)) % (W + 300)) - 150, y = 60 + i * 34;
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.beginPath(); c.ellipse(x, y, 50, 16, 0, 0, Math.PI * 2); c.ellipse(x + 34, y - 8, 34, 16, 0, 0, Math.PI * 2); c.ellipse(x - 30, y + 2, 30, 12, 0, 0, Math.PI * 2); c.fill();
    }
    // sunflowers swaying in front of the fence
    for (const [i, x] of [40, 330, 520, 860].entries()) {
      const sway = Math.sin(this.clock * 1.4 + i) * 0.06;
      c.save(); c.translate(x, GROUND_Y); c.rotate(sway);
      c.strokeStyle = '#3e8a2f'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(6, -60, 0, -118); c.stroke();
      c.fillStyle = '#4fa63c'; c.beginPath(); c.ellipse(10, -54, 14, 6, -0.5, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(-10, -80, 13, 5, 0.5, 0, Math.PI * 2); c.fill();
      c.translate(0, -122);
      for (let k = 0; k < 14; k++) { c.rotate(Math.PI / 7); c.fillStyle = k % 2 ? '#ffcf2a' : '#ffbd14'; c.beginPath(); c.ellipse(0, -20, 6, 13, 0, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = '#6b3f1d'; c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < 8; k++) { c.beginPath(); c.arc(Math.cos(k) * 6, Math.sin(k * 1.7) * 6, 1.6, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
    if (this.phase === 2 && (this.mode === 'fight' || this.mode === 'intro' && this.modeT > 2.3)) {
      // the super fly turns the light a little green
      c.fillStyle = `rgba(120,255,60,${0.06 + Math.sin(this.clock * 3) * 0.02})`;
      c.fillRect(0, 0, W, H);
    }
  }

  private drawForeground() {
    const c = this.ctx;
    // a few blades of grass in front of everything
    for (let x = 8; x < W; x += 52) {
      const s = Math.sin(this.clock * 2 + x) * 3;
      c.fillStyle = '#4fa63c';
      c.beginPath(); c.moveTo(x, GROUND_Y + 10); c.quadraticCurveTo(x + 2 + s, GROUND_Y - 6, x + 4 + s * 2, GROUND_Y - 14); c.lineTo(x + 7, GROUND_Y + 10); c.fill();
    }
  }

  private drawShovelZone() {
    const s = this.sh, c = this.ctx;
    if (this.mode !== 'fight' || s.state !== 'aim') return;
    const x0 = s.tx - 100, x1 = s.tx + 100;
    const pulse = 0.25 + Math.abs(Math.sin(this.clock * 12)) * 0.25;
    c.save();
    c.fillStyle = `rgba(255,60,40,${pulse * 0.5})`;
    c.fillRect(x0, GROUND_Y - 6, x1 - x0, 14);
    // shadow growing under the blade
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.beginPath(); c.ellipse(s.x, GROUND_Y + 2, 95, 7, 0, 0, Math.PI * 2); c.fill();
    // warning chevrons
    c.fillStyle = `rgba(255,255,255,${pulse + 0.3})`;
    c.font = 'bold 40px sans-serif'; c.textAlign = 'center';
    c.fillText('!', s.x, GROUND_Y - 30);
    c.textAlign = 'left';
    c.restore();
  }

  /** The shovel at half size: everything scaled about the blade's tip. */
  private drawShovel() {
    const s = this.sh, c = this.ctx;
    c.save();
    c.translate(s.x, s.y); c.scale(SH, SH); c.translate(-s.x, -s.y);
    this.drawShovelFull();
    c.restore();
  }

  private drawShovelFull() {
    const s = this.sh, c = this.ctx;
    const dying = this.mode === 'dying' ? this.modeT : 0;
    const crack = 1 - this.hp / this.hpMax;
    c.save();
    // handle: wood, up out of the socket, with a D grip
    const snapped = dying > 0.7;
    c.save();
    c.translate(s.x, s.y);
    c.rotate(s.tilt);
    if (!snapped) this.drawHandle(0, -290, 1);
    c.restore();
    if (snapped) {
      // the top half of the handle cartwheels away
      const f = dying - 0.7;
      c.save();
      c.translate(s.x + 220 * f, s.y - 380 - 420 * f + 700 * f * f);
      c.rotate(f * 7);
      this.drawHandle(0, 90, 0.55);
      c.restore();
    }
    // no legs on the shovel (Jack, Dec 22); the lizard and the fly keep theirs
    // the blade (it splits in two once broken)
    const drop = dying > 0.7 ? Math.min(1, (dying - 0.7) / 0.8) : 0;
    const by = dying > 0 ? lerp(s.y, s.y + Math.max(0, GROUND_Y + 30 - s.y) / SH, easeIn(drop)) : s.y;
    const split = dying > 1.5 ? easeOut(Math.min(1, (dying - 1.5) / 0.6)) : 0;
    for (const half of split > 0 ? [-1, 1] : [0]) {
      c.save();
      c.translate(s.x + half * split * 90, by);
      c.rotate(s.tilt + half * split * 0.5);
      if (half !== 0) { c.beginPath(); if (half < 0) c.rect(-300, -400, 300, 500); else c.rect(0, -400, 300, 500); c.clip(); }
      this.drawBlade(crack, dying);
      c.restore();
    }
    c.restore();
  }

  private drawHandle(x: number, len: number, a: number) {
    const c = this.ctx;
    c.globalAlpha *= a;
    // socket (steel collar)
    c.fillStyle = '#8f98a3';
    c.beginPath(); c.moveTo(-30, -230); c.lineTo(30, -230); c.lineTo(18, -300); c.lineTo(-18, -300); c.fill();
    c.fillStyle = '#c3cad3'; c.fillRect(-26, -236, 52, 8);
    c.fillStyle = '#5b636c'; for (const rx of [-12, 12]) { c.beginPath(); c.arc(rx, -258, 3, 0, Math.PI * 2); c.fill(); }
    // wooden shaft
    const top = -300 + len;
    const wg = c.createLinearGradient(-13, 0, 13, 0);
    wg.addColorStop(0, '#8a5a2b'); wg.addColorStop(0.5, '#c58a4c'); wg.addColorStop(1, '#7a4c22');
    c.fillStyle = wg;
    c.fillRect(x - 12, top - 320, 24, 320 + (len > 0 ? 0 : 0) - (len - 0));
    c.strokeStyle = 'rgba(80,46,18,0.5)'; c.lineWidth = 1.5;
    for (let y = top - 300; y < -300; y += 46) { c.beginPath(); c.moveTo(x - 4, y); c.quadraticCurveTo(x + 2, y + 14, x - 3, y + 30); c.stroke(); }
    // D grip
    c.strokeStyle = '#2f2f36'; c.lineWidth = 10;
    c.beginPath(); c.moveTo(x - 12, top - 320); c.lineTo(x - 30, top - 360); c.lineTo(x + 30, top - 360); c.lineTo(x + 12, top - 320); c.stroke();
    c.globalAlpha = 1;
  }

  private drawBlade(crack: number, dying: number) {
    const c = this.ctx;
    const BW = 380, BH = 230;
    const path = () => {
      c.beginPath();
      c.moveTo(-BW / 2, -BH);
      c.quadraticCurveTo(0, -BH - 16, BW / 2, -BH);
      c.lineTo(BW / 2 - 6, -BH * 0.45);
      c.quadraticCurveTo(BW / 2 - 30, -BH * 0.08, 0, 0);
      c.quadraticCurveTo(-BW / 2 + 30, -BH * 0.08, -BW / 2 + 6, -BH * 0.45);
      c.closePath();
    };
    const g = c.createLinearGradient(-BW / 2, 0, BW / 2, 0);
    g.addColorStop(0, '#7f8893'); g.addColorStop(0.35, '#dfe5ec'); g.addColorStop(0.55, '#b7c0ca'); g.addColorStop(1, '#6d7680');
    c.fillStyle = g; path(); c.fill();
    c.lineWidth = 5; c.strokeStyle = '#3c434b'; c.stroke();
    // a bright worn edge round the tip
    c.save(); path(); c.clip();
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 8;
    c.beginPath(); c.moveTo(-BW / 2 + 12, -BH * 0.42); c.quadraticCurveTo(-BW / 2 + 36, -BH * 0.08, 0, -4); c.quadraticCurveTo(BW / 2 - 36, -BH * 0.08, BW / 2 - 12, -BH * 0.42); c.stroke();
    // dirt on the tip after a slam
    c.fillStyle = `rgba(90,60,34,${0.55 * Math.max(this.sh.dirt, 0.25)})`;
    c.beginPath(); c.ellipse(0, -10, 150, 40, 0, 0, Math.PI * 2); c.fill();
    // cracks as it weakens
    c.strokeStyle = '#2b2f35'; c.lineWidth = 3;
    const n = Math.floor(crack * 6);
    for (let i = 0; i < n; i++) {
      let x = -120 + i * 48, y = -BH + 20 + ((i * 53) % 60);
      c.beginPath(); c.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += (j % 2 ? 14 : -10); y += 22; c.lineTo(x, y); }
      c.stroke();
    }
    if (dying > 0.7) { c.lineWidth = 5; c.beginPath(); c.moveTo(0, -BH - 10); c.lineTo(-10, -BH * 0.6); c.lineTo(8, -BH * 0.35); c.lineTo(-4, 0); c.stroke(); }
    c.restore();
    // the face: angry eyes and gritted teeth
    const blink = Math.sin(this.clock * 0.8) > 0.985;
    const angry = this.sh.state === 'aim' || this.sh.state === 'slam';
    const hit = this.hitFlash > 0;
    for (const sx of [-1, 1]) {
      const ex = sx * 62, ey = -BH + 78;
      c.fillStyle = '#ffffff';
      c.beginPath(); c.ellipse(ex, ey, 28, blink || dying > 0.7 ? 3 : angry ? 16 : 22, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#2b2f35'; c.lineWidth = 3; c.stroke();
      if (!blink && dying <= 0.7) {
        const lx = clamp((this.p.x - this.sh.x) / 60, -1, 1) * 10;
        c.fillStyle = '#1c1f24'; c.beginPath(); c.arc(ex + lx, ey + 3, 10, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ex + lx + 3, ey, 3, 0, Math.PI * 2); c.fill();
      }
      if (dying > 0.7) { c.strokeStyle = '#1c1f24'; c.lineWidth = 4; c.beginPath(); c.moveTo(ex - 12, ey - 8); c.lineTo(ex + 12, ey + 8); c.moveTo(ex + 12, ey - 8); c.lineTo(ex - 12, ey + 8); c.stroke(); }
      // brow
      c.strokeStyle = '#2b2f35'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(ex - sx * 30, ey - (angry ? 30 : 26)); c.lineTo(ex + sx * 26, ey - (angry ? 14 : 22)); c.stroke();
      c.lineCap = 'butt';
    }
    c.fillStyle = '#2b2f35';
    c.beginPath(); c.roundRect(-46, -BH + 128, 92, 26, 8); c.fill();
    c.fillStyle = '#f4f4f4';
    for (let i = 0; i < 5; i++) c.fillRect(-40 + i * 17, -BH + 132, 13, 18);
    if (hit) { c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,255,255,0.35)'; path(); c.fill(); c.restore(); }
  }

  // ------------------------------------------------------------ lizard drawing
  private drawLizardShape() {
    const lz = this.lz, c = this.ctx;
    if (!lz.path || this.mode !== 'fight') return;
    const show = lz.state === 'trace' ? lz.u : lz.state === 'gather' ? 0 : 1;
    if (show <= 0) return;
    c.save();
    c.setLineDash([6, 10]);
    c.lineDashOffset = -this.clock * 40;
    c.lineWidth = 4;
    c.strokeStyle = lz.state === 'trace' ? 'rgba(255,255,255,0.85)' : `rgba(255,90,140,${0.5 + Math.sin(this.clock * 20) * 0.3})`;
    c.beginPath();
    const n = Math.floor(show * (lz.path.pts.length - 1));
    // the trail follows the first fly round
    lz.path.pts.slice(0, n + 1).forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
    c.stroke();
    c.restore();
  }

  private drawLizard() {
    const c = this.ctx, lz = this.lz;
    const ox = lz.x;
    const dying = this.mode === 'dying' ? this.modeT : 0;
    const breathe = Math.sin(this.clock * 2.4) * 0.03;
    c.save();
    c.translate(ox, 0);
    // the rock he lives on
    const rg = c.createLinearGradient(0, 360, 0, GROUND_Y);
    rg.addColorStop(0, '#a3a19a'); rg.addColorStop(1, '#6e6b64');
    c.fillStyle = rg;
    c.beginPath(); c.moveTo(640, GROUND_Y + 4); c.quadraticCurveTo(650, 380, 720, 372); c.quadraticCurveTo(820, 360, 880, 380); c.quadraticCurveTo(920, 400, 920, GROUND_Y + 4); c.closePath(); c.fill();
    c.fillStyle = '#6dab4c'; c.beginPath(); c.ellipse(760, 372, 50, 7, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.15)'; c.beginPath(); c.ellipse(780, 420, 70, 14, 0, 0, Math.PI * 2); c.fill();

    const flip = dying > 0.4 && dying < 1.6;
    c.save();
    if (flip) { const f = Math.min(1, (dying - 0.4) / 0.3); c.translate(780, 360); c.scale(1, 1 - 2 * f * (dying < 1.3 ? 1 : 1 - (dying - 1.3) / 0.3)); c.translate(-780, -360); }
    // tail curling behind, swishing
    const sw = Math.sin(this.clock * 2) * 8;
    c.strokeStyle = '#4c9a3a'; c.lineCap = 'round';
    c.lineWidth = 22;
    c.beginPath(); c.moveTo(860, 350); c.quadraticCurveTo(920, 340 + sw, 900, 300 + sw); c.stroke();
    c.lineWidth = 14; c.beginPath(); c.moveTo(900, 302 + sw); c.quadraticCurveTo(880, 275 + sw, 864, 292 + sw); c.stroke();
    c.lineWidth = 8; c.beginPath(); c.arc(872, 296 + sw, 8, -1, 3); c.stroke();
    c.lineCap = 'butt';
    // legs gripping the rock, or scuttling when he walks on and off
    const walking = Math.abs(this.gait.lzV) > 15;
    const back = this.gait.lzV > 0 ? 1 : -1;
    c.fillStyle = '#3f8a30';
    for (const [lx, ly, off] of [[730, 372, 0], [840, 372, Math.PI]] as const) {
      const ph = this.gait.lz + off;
      const lift = walking ? Math.max(0, Math.sin(ph)) * 12 : 0;
      const sw = walking ? Math.cos(ph) * 12 * back : 0;
      c.beginPath(); c.ellipse(lx + sw * 0.4, ly - 10 - lift * 0.5, 14, 20, 0.3 + sw * 0.02, 0, Math.PI * 2); c.fill();
      for (let t = -1; t <= 1; t++) { c.beginPath(); c.ellipse(lx - 6 + t * 9 + sw, ly + 6 - lift, 5, 3, 0, 0, Math.PI * 2); c.fill(); }
    }
    if (walking) c.translate(0, -Math.abs(Math.sin(this.gait.lz)) * 4);
    // body
    c.save();
    c.translate(790, 345); c.scale(1 + breathe, 1 - breathe);
    const bg = c.createLinearGradient(0, -40, 0, 40);
    bg.addColorStop(0, '#6cc44c'); bg.addColorStop(0.6, '#4ea53a'); bg.addColorStop(1, '#e4d66a');
    c.fillStyle = bg;
    c.beginPath(); c.ellipse(0, 0, 92, 38, 0, 0, Math.PI * 2); c.fill();
    // back ridge
    c.fillStyle = '#2f7a26';
    for (let i = 0; i < 9; i++) { const x = -70 + i * 17; c.beginPath(); c.moveTo(x - 7, -34 + Math.abs(x) * 0.08); c.lineTo(x, -46 + Math.abs(x) * 0.1); c.lineTo(x + 7, -34 + Math.abs(x) * 0.08); c.fill(); }
    // spots
    c.fillStyle = 'rgba(30,90,30,0.45)';
    for (const [sx, sy, r] of [[-30, -12, 8], [10, -18, 10], [44, -8, 7], [-6, 6, 6], [60, 10, 5]]) { c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.fill(); }
    c.restore();
    // head
    const bob = Math.sin(this.clock * 3) * 2 + (lz.chew > 0 ? Math.abs(Math.sin(lz.chew * 26)) * 4 : 0);
    c.save();
    c.translate(700, 330 + bob);
    const hg = c.createLinearGradient(0, -40, 0, 40);
    hg.addColorStop(0, '#74cc52'); hg.addColorStop(1, '#4ea53a');
    c.fillStyle = hg;
    c.beginPath(); c.ellipse(4, 0, 50, 36, -0.08, 0, Math.PI * 2); c.fill();
    // snout and the mouth (it opens for the tongue)
    const open = lz.mouth;
    c.fillStyle = '#62b947';
    c.beginPath(); c.ellipse(-34, 2 - open * 6, 26, 16, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e4d66a';
    c.beginPath(); c.ellipse(-30, 16 + open * 8, 24, 10, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#7a1f34';
    c.beginPath(); c.ellipse(-36, 8 + open * 1, 18, 2 + open * 9, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(30,60,20,0.8)'; c.beginPath(); c.arc(-52, -4 - open * 6, 2.2, 0, Math.PI * 2); c.fill();
    // throat pouch puffs while he chews
    if (lz.chew > 0) { c.fillStyle = '#f1a33a'; c.beginPath(); c.ellipse(4, 30, 22 + Math.sin(lz.chew * 26) * 4, 14, 0, 0, Math.PI * 2); c.fill(); }
    // the turret eye that follows the flies
    c.fillStyle = '#58b043'; c.beginPath(); c.arc(8, -22, 22, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#3f8a30'; c.lineWidth = 2;
    for (let r = 8; r < 22; r += 5) { c.beginPath(); c.arc(8, -22, r, 0, Math.PI * 2); c.stroke(); }
    const la = Math.atan2(lz.look.y - (330 - 22), lz.look.x - (700 + ox + 8));
    const dead = dying > 0.4;
    if (dead) {
      c.strokeStyle = '#1c1f24'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, -30); c.lineTo(16, -14); c.moveTo(16, -30); c.lineTo(0, -14); c.stroke();
    } else {
      c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(8 + Math.cos(la) * 9, -22 + Math.sin(la) * 9, 8, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#111'; c.beginPath(); c.arc(8 + Math.cos(la) * 11, -22 + Math.sin(la) * 11, 4.5, 0, Math.PI * 2); c.fill();
    }
    if (this.hitFlash > 0) { c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.ellipse(4, 0, 52, 38, 0, 0, Math.PI * 2); c.fill(); }
    c.restore();
    c.restore();
    // dizzy stars when he's beaten
    if (dying > 0.2 && dying < 2.4) {
      for (let i = 0; i < 3; i++) {
        const a = this.clock * 5 + (i / 3) * Math.PI * 2;
        this.star(700 + Math.cos(a) * 40, 280 + Math.sin(a) * 12, 7, '#ffe066');
      }
    }
    c.restore();
  }

  private star(x: number, y: number, r: number, color: string) {
    const c = this.ctx;
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath(); c.fill();
  }

  private drawTongue() {
    const lz = this.lz, c = this.ctx;
    if (this.mode !== 'fight' || !(lz.state === 'reach' || lz.state === 'tongue' || lz.state === 'retract') || !lz.path) return;
    const m = this.mouth();
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    const trace = () => {
      c.beginPath(); c.moveTo(m.x, m.y);
      if (lz.state === 'tongue') {
        const p0 = lz.path!.pts[0];
        c.quadraticCurveTo((m.x + p0.x) / 2, (m.y + p0.y) / 2 + 30, p0.x, p0.y);
        const n = Math.floor(lz.u * (lz.path!.pts.length - 1));
        for (let i = 1; i <= n; i++) c.lineTo(lz.path!.pts[i].x, lz.path!.pts[i].y);
        c.lineTo(lz.tip.x, lz.tip.y);
      } else {
        c.quadraticCurveTo((m.x + lz.tip.x) / 2, (m.y + lz.tip.y) / 2 + 20, lz.tip.x, lz.tip.y);
      }
    };
    c.strokeStyle = '#a3264a'; c.lineWidth = 13; trace(); c.stroke();
    c.strokeStyle = '#ef6f95'; c.lineWidth = 8; trace(); c.stroke();
    c.strokeStyle = 'rgba(255,220,230,0.7)'; c.lineWidth = 2; trace(); c.stroke();
    // the sticky tip
    const tg = c.createRadialGradient(lz.tip.x - 4, lz.tip.y - 4, 2, lz.tip.x, lz.tip.y, 16);
    tg.addColorStop(0, '#ffd0de'); tg.addColorStop(1, '#d93d6c');
    c.fillStyle = tg; c.beginPath(); c.arc(lz.tip.x, lz.tip.y, 15, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  private drawFlies() {
    const c = this.ctx;
    for (const f of this.flies) {
      if (f.eaten) continue;
      this.drawLittleFly(f.x, f.y, 1, f.seed, f.stuck);
    }
    void c;
  }

  private drawLittleFly(x: number, y: number, s: number, seed: number, stuck = false) {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.scale(s, s);
    const flap = Math.sin(this.clock * 60 + seed) * 0.6;
    c.fillStyle = 'rgba(220,240,255,0.7)';
    for (const sx of [-1, 1]) { c.save(); c.rotate(sx * (0.5 + flap * (stuck ? 0.1 : 1))); c.beginPath(); c.ellipse(sx * 6, -7, 7, 4, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    c.fillStyle = '#2b2f36'; c.beginPath(); c.ellipse(0, 0, 7, 5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c0313f'; c.beginPath(); c.arc(-5, -1, 3, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(-1, -3, 2.4, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  // ------------------------------------------------------------ super fly drawing
  private drawFertilizer() {
    const c = this.ctx;
    const x = 620, y = GROUND_Y;
    const emptied = this.mode === 'fight' || this.mode === 'dying' || this.mode === 'won' || (this.mode === 'intro' && this.modeT > 2.3);
    c.save();
    c.translate(x, y);
    c.fillStyle = 'rgba(0,0,0,0.2)'; c.beginPath(); c.ellipse(0, 0, 56, 8, 0, 0, Math.PI * 2); c.fill();
    const bg = c.createLinearGradient(-50, 0, 50, 0);
    bg.addColorStop(0, '#c9b27a'); bg.addColorStop(0.5, '#e8d39a'); bg.addColorStop(1, '#b49a62');
    c.fillStyle = bg;
    c.beginPath();
    c.moveTo(-48, 0); c.lineTo(-44, -76); c.quadraticCurveTo(-30, -92, -20, -84); c.quadraticCurveTo(0, -96, 20, -84); c.quadraticCurveTo(32, -92, 44, -76); c.lineTo(48, 0); c.closePath();
    c.fill();
    c.strokeStyle = '#8a7444'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#2f7a26'; c.fillRect(-38, -66, 76, 42);
    c.fillStyle = '#f9f3d8'; c.font = 'bold 13px sans-serif'; c.textAlign = 'center';
    c.fillText('SUPER', 0, -49); c.fillText('GROW', 0, -33);
    c.fillStyle = '#ffd83a'; this.star(30, -62, 7, '#ffd83a');
    // a green glow pooled at the open top, gone once it has been drunk
    if (!emptied) {
      c.globalCompositeOperation = 'lighter';
      const gg = c.createRadialGradient(0, -88, 2, 0, -88, 26);
      gg.addColorStop(0, 'rgba(180,255,90,0.9)'); gg.addColorStop(1, 'rgba(180,255,90,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(0, -88, 26, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = 'rgba(60,40,20,0.6)'; c.beginPath(); c.ellipse(0, -86, 18, 4, 0, 0, Math.PI * 2); c.fill();
    }
    c.textAlign = 'left';
    c.restore();
  }

  private drawSuperFly() {
    const f = this.sf, c = this.ctx;
    if (this.mode === 'banner') return;
    if (f.scale < 0.2) { this.drawLittleFly(f.x, f.y, 1.4, 1); return; }
    const s = f.scale;
    c.save();
    c.translate(f.x, f.y);
    c.scale(s * -f.dir, s); // drawn facing left, flipped toward you
    // aura
    c.save();
    c.globalCompositeOperation = 'lighter';
    const ag = c.createRadialGradient(0, 0, 20, 0, 0, 110);
    ag.addColorStop(0, `rgba(170,255,70,${0.35 * f.glow})`); ag.addColorStop(1, 'rgba(170,255,70,0)');
    c.fillStyle = ag; c.beginPath(); c.arc(0, 0, 110, 0, Math.PI * 2); c.fill();
    c.restore();
    const flap = Math.sin(this.clock * 70);
    // back wings, a blur
    c.fillStyle = 'rgba(210,240,255,0.45)';
    for (const sx of [1, -1]) {
      c.save(); c.translate(18, -26); c.rotate(-0.9 + sx * 0.25 + flap * 0.5);
      c.beginPath(); c.ellipse(36, 0, 46, 18, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(120,150,170,0.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(70, -4); c.moveTo(10, 4); c.lineTo(60, 10); c.stroke();
      c.restore();
    }
    // abdomen with glowing stripes
    const bg = c.createLinearGradient(20, -30, 80, 30);
    bg.addColorStop(0, '#2a3b22'); bg.addColorStop(1, '#14200f');
    c.fillStyle = bg; c.beginPath(); c.ellipse(46, 6, 44, 32, 0.15, 0, Math.PI * 2); c.fill();
    c.strokeStyle = `rgba(170,255,70,${0.5 + f.glow * 0.4})`; c.lineWidth = 4;
    for (const sx of [30, 48, 66]) { c.beginPath(); c.ellipse(sx, 8, 4, 26 - Math.abs(sx - 48) * 0.4, 0.15, -1.3, 1.3); c.stroke(); }
    // legs hanging, and two buff front arms flexing
    c.strokeStyle = '#1a2614'; c.lineWidth = 5; c.lineCap = 'round';
    // legs run on air, faster the faster he flies
    const run = 4 + Math.min(10, Math.abs(this.gait.sfV) / 30);
    for (const [i, lx] of [10, 26, 40].entries()) {
      const ph = this.gait.sf + i * 2.1;
      const kx = Math.cos(ph) * run * 0.8, k = Math.sin(ph) * run;
      c.beginPath(); c.moveTo(lx, 26); c.lineTo(lx - 6 + kx, 46 + k); c.lineTo(lx - 2 + kx * 1.6, 62 + k - Math.max(0, Math.cos(ph)) * run); c.stroke();
    }
    const flex = Math.sin(this.clock * 4) * 0.2 + f.recoil * 0.5;
    for (const sy of [-1, 1]) {
      c.save(); c.translate(-12, 14 + sy * 6); c.rotate(0.6 + flex * sy * 0.3);
      c.fillStyle = '#2f4626'; c.beginPath(); c.ellipse(-14, 0, 16, 9, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(-30, -10, 10, 13, -0.6, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#1a2614'; c.beginPath(); c.arc(-34, -20, 6, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.lineCap = 'butt';
    // thorax
    const tg = c.createRadialGradient(-6, -14, 4, 0, 0, 34);
    tg.addColorStop(0, '#5c7d46'); tg.addColorStop(1, '#22341b');
    c.fillStyle = tg; c.beginPath(); c.arc(0, 0, 32, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.ellipse(-8, -16, 14, 6, -0.4, 0, Math.PI * 2); c.fill();
    // head, puffing up before a spit
    const puff = f.wind > 0 ? 1 + (1 - f.wind / 0.38) * 0.25 : 1 + f.recoil * -0.1;
    c.save(); c.translate(-36, -6); c.scale(puff, puff);
    c.fillStyle = '#2a3b22'; c.beginPath(); c.arc(0, 0, 24, 0, Math.PI * 2); c.fill();
    // huge red compound eyes with a honeycomb sheen
    for (const [ex, ey] of [[-8, -12], [8, -14]] as const) {
      const eg = c.createRadialGradient(ex - 4, ey - 4, 2, ex, ey, 15);
      eg.addColorStop(0, '#ff7a6a'); eg.addColorStop(1, '#a3121f');
      c.fillStyle = eg; c.beginPath(); c.arc(ex, ey, 14, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.25)';
      for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(ex + Math.cos(i) * 7, ey + Math.sin(i * 1.3) * 7, 1.6, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.arc(ex - 5, ey - 6, 3, 0, Math.PI * 2); c.fill();
    }
    // an angry brow and the mouth it spits from
    c.strokeStyle = '#0f170b'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-22, -28); c.lineTo(2, -22); c.lineTo(20, -30); c.stroke();
    c.fillStyle = f.wind > 0 ? '#c8ff6a' : '#0f170b';
    c.beginPath(); c.ellipse(-16, 12, 7, 4 + f.recoil * 4, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    // a drip of fertilizer now and then
    if (this.hitFlash > 0) { c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.arc(10, 0, 58, 0, Math.PI * 2); c.fill(); }
    c.restore();
    if (Math.random() < 0.05 && this.mode === 'fight') this.emit({ x: f.x, y: f.y + 30, vx: 0, vy: 40, life: 1, size: 3, color: '#9dff6a', g: 500, glow: true });
  }

  // ------------------------------------------------------------ the bee (phase 3 mini boss)
  private startBee() {
    const b = this.bee;
    // the fly leaves by the nearer side, the bee buzzes in from the other one
    b.side = this.sf.x < W / 2 ? 1 : -1;
    b.fromX = b.side > 0 ? W + 70 : -70;
    b.x = b.fromX; b.y = 120;
    b.hx = b.side > 0 ? 640 : 260; b.hy = 190;
    Object.assign(b, { state: 'in', t: 0, wind: 0, shots: 0, hp: BEE_HP, flash: 0, vy: 0, rot: 0, recoil: 0 });
    this.sfx?.whoosh(this.at(this.sf.x), 0.4);
  }

  private updateBee(dt: number) {
    const b = this.bee;
    if (b.state === 'none') return;
    b.t += dt;
    b.flash = Math.max(0, b.flash - dt);
    b.recoil = Math.max(0, b.recoil - dt * 4);
    if (this.mode === 'dying' && (b.state === 'in' || b.state === 'hover')) { b.state = 'out'; b.t = 0; }
    const p = this.p;
    if (b.state === 'in') {
      // waits until the fly is off the screen, then buzzes in on a wavy line
      const k = clamp((b.t - 0.7) / 1.1, 0, 1);
      if (k === 1 && b.t - dt < 1.8) this.sfx?.whoosh(this.at(b.hx), 0.25);
      const e = easeOut(k);
      b.x = lerp(b.fromX, b.hx, e);
      b.y = lerp(120, b.hy, e) + Math.sin(b.t * 10) * 14 * (1 - e);
      if (k >= 1) { b.state = 'hover'; b.t = 0; b.wind = 0; }
    } else if (b.state === 'hover') {
      // drifts a little and keeps an eye on you
      b.x = b.hx + Math.sin(b.t * 1.7) * 60;
      b.y = b.hy + Math.sin(b.t * 3.1) * 18;
      if (b.wind > 0) {
        b.wind -= dt;
        if (b.wind <= 0) this.beeShoot();
      } else if (b.t > 0.9 + b.shots * BEE_GAP) {
        if (b.shots >= BEE_SHOTS) { b.state = 'out'; b.t = 0; this.sfx?.whoosh(this.at(b.x), 0.3); }
        else { b.wind = 0.5; this.sfx?.windup(0.5, this.at(b.x)); }
      }
    } else if (b.state === 'out') {
      b.x += b.side * 420 * dt;
      b.y -= 260 * dt;
      if (b.y < -80 || b.x < -100 || b.x > W + 100) { b.state = 'none'; b.next = 9 + Math.random() * 4; }
    } else if (b.state === 'dead') {
      b.vy += 1300 * dt; b.y += b.vy * dt; b.rot += dt * 9;
      if (b.y > GROUND_Y - 10) {
        for (let i = 0; i < 10; i++) this.emit({ x: b.x, y: GROUND_Y - 6, vx: (Math.random() - 0.5) * 240, vy: -120 - Math.random() * 160, life: 0.5, size: 3, color: '#ffc21a', g: 700 });
        this.sfx?.pop(this.at(b.x), 0.7);
        b.state = 'none'; b.next = 10 + Math.random() * 4;
      }
    }
    // touching the bee stings
    if ((b.state === 'hover' || b.state === 'in') && Math.hypot(p.x + PW / 2 - b.x, p.y + PH / 2 - b.y) < 40) this.hurtPlayer(b.x, DMG.bee);
  }

  /** One triangle, aimed at where you are right now, dead straight (like the Mechanic's smoke). */
  private beeShoot() {
    const b = this.bee, p = this.p;
    const mx = b.x, my = b.y + 22;
    const a = Math.atan2(p.y + PH / 2 - my, p.x + PW / 2 - mx);
    this.tris.push({ x: mx, y: my, vx: Math.cos(a) * BEE_SHOT_SPEED, vy: Math.sin(a) * BEE_SHOT_SPEED, rot: a, spin: 6, age: 0, bee: true });
    b.shots++; b.recoil = 1;
    this.sfx?.splat(0.5, this.at(mx));
    for (let i = 0; i < 8; i++) this.emit({ x: mx, y: my, vx: (Math.random() - 0.5) * 180, vy: (Math.random() - 0.5) * 180, life: 0.3, size: 2.5, color: '#ffd24a', g: 0, glow: true });
  }

  private beeHit(bolt: Bolt): boolean {
    const b = this.bee;
    if (b.state !== 'in' && b.state !== 'hover') return false;
    if (Math.hypot(bolt.x - b.x, bolt.y - b.y) > 30) return false;
    bolt.life = 0;
    b.hp -= BOLT_DMG; b.flash = 0.12;
    this.sfx?.bonk(this.at(b.x), 0.4);
    for (let i = 0; i < 5; i++) this.emit({ x: bolt.x, y: bolt.y, vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, life: 0.25, size: 2, color: '#ffe27a', g: 300, glow: true });
    if (b.hp <= 0) {
      b.state = 'dead'; b.vy = -260; b.t = 0;
      this.score += 75; this.config.onScoreUpdate(this.score);
      this.sfx?.pop(this.at(b.x), 1.3); this.shake = Math.max(this.shake, 0.25);
      for (let i = 0; i < 14; i++) this.emit({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 320, vy: (Math.random() - 0.5) * 320, life: 0.5, size: 3, color: i % 2 ? '#ffc21a' : '#2a1a08', g: 200 });
    }
    return true;
  }

  private drawBee() {
    const b = this.bee, c = this.ctx;
    if (b.state === 'none') return;
    const face = b.state === 'dead' ? 1 : (this.p.x + PW / 2 < b.x ? 1 : -1);
    c.save();
    c.translate(b.x, b.y);
    if (b.state === 'dead') c.rotate(b.rot);
    c.scale(-face, 1); // drawn facing right, flipped toward you
    if (b.flash > 0) c.filter = 'brightness(1.8)';
    // wings: fast blur of two ovals
    const flap = Math.sin(this.clock * 60) * 0.35;
    c.fillStyle = 'rgba(220,240,255,0.65)'; c.strokeStyle = 'rgba(90,120,150,0.6)'; c.lineWidth = 1.5;
    for (const [ox, rot] of [[-4, -0.6 + flap], [6, -0.3 - flap]] as const) {
      c.save(); c.translate(ox, -14); c.rotate(rot);
      c.beginPath(); c.ellipse(0, -12, 9, 16, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.restore();
    }
    // body: striped oval with a stinger
    c.fillStyle = '#2a1a08';
    c.beginPath(); c.moveTo(-26, 4); c.lineTo(-40, 8); c.lineTo(-26, 12); c.fill();
    const bg = c.createLinearGradient(0, -18, 0, 20);
    bg.addColorStop(0, '#ffe066'); bg.addColorStop(1, '#e8a100');
    c.fillStyle = bg;
    c.beginPath(); c.ellipse(-4, 6, 26, 17, 0, 0, Math.PI * 2); c.fill();
    c.save(); c.beginPath(); c.ellipse(-4, 6, 26, 17, 0, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#2a1a08';
    for (const sx of [-20, -8, 4]) c.fillRect(sx, -14, 6, 40);
    c.restore();
    c.strokeStyle = '#2a1a08'; c.lineWidth = 2; c.beginPath(); c.ellipse(-4, 6, 26, 17, 0, 0, Math.PI * 2); c.stroke();
    // head with an angry brow
    c.fillStyle = '#2a1a08'; c.beginPath(); c.arc(24, 0, 13, 0, Math.PI * 2); c.fill();
    if (b.state === 'dead') {
      c.strokeStyle = '#fff'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(24, -6); c.lineTo(32, 2); c.moveTo(32, -6); c.lineTo(24, 2); c.stroke();
    } else {
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(29, -2, 4.5, 5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#c0161f'; c.beginPath(); c.arc(30.5, -1, 2.2, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#ffd24a'; c.lineWidth = 2; c.beginPath(); c.moveTo(23, -9); c.lineTo(34, -5); c.stroke();
    }
    // antennae
    c.strokeStyle = '#2a1a08'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(22, -11); c.quadraticCurveTo(24, -24, 18, -28); c.moveTo(27, -11); c.quadraticCurveTo(32, -24, 30, -29); c.stroke();
    // charging glow at the stinger end of the mouth
    if (b.wind > 0) {
      c.globalCompositeOperation = 'lighter';
      const r = 10 + (0.5 - b.wind) * 30;
      const g = c.createRadialGradient(30, 14, 1, 30, 14, r);
      g.addColorStop(0, 'rgba(255,210,70,0.9)'); g.addColorStop(1, 'rgba(255,210,70,0)');
      c.fillStyle = g; c.beginPath(); c.arc(30, 14, r, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    // a small health bar over it, it's a mini boss
    if (b.state === 'in' || b.state === 'hover') {
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(b.x - 24, b.y - 46, 48, 6);
      c.fillStyle = '#ffc21a'; c.fillRect(b.x - 23, b.y - 45, 46 * Math.max(0, b.hp) / BEE_HP, 4);
    }
  }

  private drawTris() {
    const c = this.ctx;
    for (const t of this.tris) {
      c.save();
      c.translate(t.x, t.y); c.rotate(t.rot);
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(0, 0, 2, 0, 0, 26);
      const glow = t.bee ? '255,200,60' : '190,255,90';
      g.addColorStop(0, `rgba(${glow},0.7)`); g.addColorStop(1, `rgba(${glow},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 26, 0, Math.PI * 2); c.fill();
      c.globalCompositeOperation = 'source-over';
      c.beginPath();
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 3; c.lineTo(Math.cos(a) * 15, Math.sin(a) * 15); }
      c.closePath();
      c.fillStyle = t.bee ? '#ffc21a' : '#7dff3a'; c.fill();
      c.lineWidth = 3; c.strokeStyle = t.bee ? '#2a1a08' : '#ffffff'; c.stroke();
      c.restore();
    }
  }

  // ------------------------------------------------------------ player, bolts, particles
  private drawPlayer() {
    const p = this.p, c = this.ctx;
    if (p.inv > 0 && Math.floor(p.inv * 14) % 2 === 0) return;
    if (this.mode === 'lost' && this.modeT > 0.2) {
      // knocked flat
      c.save(); c.translate(p.x + PW / 2, GROUND_Y); c.rotate(-Math.PI / 2 * Math.min(1, this.modeT * 3) * p.dir); c.globalAlpha = 0.9;
      if (this.images.player) c.drawImage(this.images.player, -PW / 2, -PH, PW, PH);
      c.restore();
      return;
    }
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.2)';
    const air = clamp((GROUND_Y - (p.y + PH)) / 200, 0, 1);
    c.beginPath(); c.ellipse(p.x + PW / 2, GROUND_Y + 2, 22 * (1 - air * 0.5), 5, 0, 0, Math.PI * 2); c.fill();
    const bob = p.onGround && Math.abs(p.vx) > 40 ? Math.abs(Math.sin(p.run)) * -4 : 0;
    const sx = 1 + p.squash * 0.6, sy = 1 - p.squash * 0.6;
    c.translate(p.x + PW / 2, p.y + PH + bob);
    c.rotate(p.onGround ? Math.sin(p.run) * 0.06 : clamp(p.vx / MOVE, -1, 1) * 0.12);
    c.scale(sx * p.dir, sy);
    if (this.images.player) c.drawImage(this.images.player, -PW / 2, -PH, PW, PH);
    else { c.fillStyle = '#ff9a1f'; c.beginPath(); c.roundRect(-PW / 2, -PH, PW, PH, 12); c.fill(); }
    c.restore();
    if (p.muzzle > 0) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = 'rgba(200,255,140,0.9)';
      c.beginPath(); c.arc(p.dir > 0 ? p.x + PW + 4 : p.x - 4, p.y + PH * 0.42, 10, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }

  /** Drawn exactly like Metal Mechanics' green bolts: a glowing tail, a bright core, a white heart. */
  /** Metal Mechanics' bolt shape, in a solid green that reads against the bright garden sky. */
  private drawBolts() {
    const c = this.ctx;
    c.save();
    c.lineCap = 'round';
    for (const b of this.bolts) {
      const dir = Math.sign(b.vx) || 1;
      const tail = b.x - dir * 46;
      const grad = c.createLinearGradient(tail, 0, b.x, 0);
      grad.addColorStop(0, 'rgba(40,190,30,0)');
      grad.addColorStop(1, 'rgba(50,210,40,0.85)');
      c.strokeStyle = grad; c.lineWidth = 9;
      c.beginPath(); c.moveTo(tail, b.y); c.lineTo(b.x, b.y); c.stroke();
      c.strokeStyle = '#3fdc2a'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(b.x - dir * 26, b.y); c.lineTo(b.x, b.y); c.stroke();
      c.strokeStyle = '#c8ff8a'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(b.x - dir * 20, b.y); c.lineTo(b.x, b.y); c.stroke();
    }
    c.restore();
  }

  private drawParticles(glowing: boolean) {
    const c = this.ctx;
    c.save();
    if (glowing) c.globalCompositeOperation = 'lighter';
    for (const q of this.particles) {
      if (!!q.glow !== glowing) continue;
      const k = q.life / q.max;
      c.globalAlpha = Math.min(1, k * 1.6);
      c.fillStyle = q.color;
      const r = q.grow ? q.size * (1.6 - k * 0.6) : q.size * (0.4 + k * 0.6);
      if (q.kind === 'chip' || q.kind === 'leaf') {
        c.save(); c.translate(q.x, q.y); c.rotate(q.rot ?? 0);
        if (q.kind === 'leaf') { c.beginPath(); c.ellipse(0, 0, r, r * 0.45, 0, 0, Math.PI * 2); c.fill(); }
        else c.fillRect(-r / 2, -r / 2, r, r * 0.8);
        c.restore();
      } else {
        c.beginPath(); c.arc(q.x, q.y, r, 0, Math.PI * 2); c.fill();
      }
    }
    c.restore();
  }

  // ---------------------------------------------------------------- HUD
  private drawHud() {
    const c = this.ctx;
    // your health bar, drawn like Metal Mechanics' (and right of the page's home button)
    const p = this.p;
    {
      const hx = 96, hy = 20, hw = 200, hh = 12;
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(hx - 4, hy - 4, hw + 8, hh + 8);
      c.fillStyle = '#1a2a10'; c.fillRect(hx, hy, hw, hh);
      const k = p.hp / PLAYER_MAX_HP;
      c.fillStyle = p.healFlash > 0 ? '#d9ffb0' : p.hurtFlash > 0 ? '#ffffff' : k > 0.5 ? '#7ddc3a' : k > 0.25 ? '#facc15' : '#ef4444';
      c.fillRect(hx, hy, hw * k, hh);
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(hx, hy, hw, hh);
      c.fillStyle = '#fff'; c.font = 'bold 12px sans-serif'; c.textAlign = 'left';
      c.fillText(`YOU  ${Math.ceil(p.hp)} HP`, hx, hy - 6);
      c.font = 'bold 14px sans-serif';
      c.fillText(`SCORE ${this.score}`, hx, hy + hh + 20);
      if (p.healFlash > 0) { c.fillStyle = '#b6ff7a'; c.fillText(`+${PHASE_HEAL} HP`, hx + 110, hy + hh + 20); }
    }
    // the boss's bar top right, same style
    const bw = 260, bh = 12, bx = W - bw - 20, by = 20;
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    c.fillStyle = '#330000'; c.fillRect(bx, by, bw, bh);
    c.fillStyle = this.hitFlash > 0 ? '#ffb4b4' : '#ef4444';
    c.fillRect(bx, by, bw * Math.max(0, this.hp / this.hpMax), bh);
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(bx, by, bw, bh);
    c.fillStyle = '#fff'; c.font = 'bold 12px sans-serif'; c.textAlign = 'right';
    c.fillText(`PHASE ${this.phase + 1}  ${GARDEN_BOSSES[this.phase].name.toUpperCase()}  ${Math.max(0, Math.ceil(this.hp))} HP`, bx + bw, by - 6);
    c.textAlign = 'left';
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i < this.phase ? '#7dff3a' : i === this.phase ? '#ffd83a' : 'rgba(255,255,255,0.35)';
      c.beginPath(); c.arc(bx + bw - 8 - (2 - i) * 18, by + bh + 14, 6, 0, Math.PI * 2); c.fill();
    }
    // the banner between phases
    if (this.mode === 'banner') {
      const t = this.modeT;
      const inK = easeOut(clamp(t / 0.35, 0, 1)), outK = easeIn(clamp((t - 1.7) / 0.35, 0, 1));
      const x = lerp(-W, 0, inK) + lerp(0, W, outK);
      c.save();
      c.translate(x, 0);
      c.fillStyle = 'rgba(20,40,16,0.75)'; c.fillRect(0, 200, W, 120);
      c.fillStyle = '#ffd83a'; c.fillRect(0, 200, W, 4); c.fillRect(0, 316, W, 4);
      c.textAlign = 'center';
      c.font = 'bold 22px sans-serif'; c.fillStyle = '#c8ff6a';
      c.fillText(`PHASE ${this.phase + 1} OF 3`, W / 2, 240);
      c.font = 'bold 46px sans-serif'; c.fillStyle = '#ffffff'; c.lineWidth = 6; c.strokeStyle = '#1b3315';
      c.strokeText(GARDEN_BOSSES[this.phase].name.toUpperCase(), W / 2, 292); c.fillText(GARDEN_BOSSES[this.phase].name.toUpperCase(), W / 2, 292);
      c.textAlign = 'left';
      c.restore();
    }
    if (this.mode === 'dying' && this.modeT > 0.4 && this.phase < 2) {
      const t = this.modeT - 0.4;
      c.save(); c.textAlign = 'center';
      c.globalAlpha = Math.min(1, t * 3) * (t > 2.2 ? Math.max(0, 1 - (t - 2.2) * 3) : 1);
      const pop = t < 0.25 ? 1.6 - t * 2.4 : 1;
      c.translate(W / 2, 170); c.scale(pop, pop);
      c.font = 'bold 50px sans-serif'; c.lineWidth = 8; c.strokeStyle = '#1b3315'; c.fillStyle = '#ffd83a';
      const msg = this.phase === 0 ? 'SHOVEL BROKEN!' : 'LIZARD BEATEN!';
      c.strokeText(msg, 0, 0); c.fillText(msg, 0, 0);
      c.restore();
    }
    if (this.mode === 'won') {
      const t = this.modeT;
      c.save(); c.textAlign = 'center';
      c.globalAlpha = Math.min(1, t * 3);
      const pop = t < 0.3 ? 1.8 - t * 2.67 : 1 + Math.sin(Math.min(1, (t - 0.3) / 0.4) * Math.PI) * 0.05;
      c.translate(W / 2, 200); c.scale(pop, pop);
      c.font = 'bold 56px sans-serif'; c.lineWidth = 9; c.strokeStyle = '#1b3315'; c.fillStyle = '#c8ff6a';
      c.strokeText('GARDEN SAVED!', 0, 0); c.fillText('GARDEN SAVED!', 0, 0);
      c.restore();
    }
  }

}
