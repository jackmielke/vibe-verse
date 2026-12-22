import { useEffect, useRef, useState, useCallback } from 'react';
import { provideSpot } from '@/lib/vibeSpot';
import { Character } from '@/vibequest/useCharacters';
import { TouchGamepad, TouchState } from '@/vibequest/components/TouchGamepad';
import {
  drawMetalMan, drawMechArm, drawPauldron, drawFireOrb, drawFireWave, drawFootKnight, drawHorseKnight, drawArrow, legDrop,
} from '@/vibequest/components/metalDraw';
import { holdGoofy, releaseGoofy } from '@/vibequest/lib/goofyAudio';

interface StarWarsShooterProps {
  selectedCharacter: Character;
  onBack: () => void;
  onChangeCharacter?: () => void;
  onChangeMode?: () => void;
}

// ---- Constants ----
const CANVAS_W = 900;
const CANVAS_H = 550;
const GROUND_Y = 450;
const GRAVITY = 1800;
const JUMP_V = -720;
const MOVE_SPEED = 340;
const PLAYER_W = 54;
const PLAYER_H = 72;
const BOLT_SPEED = 780;
const BOLT_COOLDOWN = 0.22;
const VADER_W = 340;
const VADER_H = 460;
/** Jack, Dec 22 2026: 230 health (was 300); every bolt does PLAYER_BOLT_DMG (5), so 46 hits. */
const VADER_MAX_HP = 230;
const SHOCKWAVE_H = 50;
const SHOCKWAVE_SPEED = 300;
const ATTACK_INTERVAL = 2.4;
const WINDUP_TIME = 0.85;

interface Bolt { x: number; y: number; vx: number; alive: boolean }
/**
 * Knights. The Metal Mechanic stomps, the ceiling opens and they drop in.
 * Numbers are Jack's (Nov 28 2026), all in one table so they are easy to
 * tune: Ferdi (the player) has PLAYER_MAX_HP and every player bolt does
 * PLAYER_BOLT_DMG.
 */
type TrooperKind = 'dagger' | 'sword' | 'horse';
const TROOPER_SPEC: Record<TrooperKind, {
  hp: number; shield: number; speed: number; fastSpeed: number; range: number;
  fireEvery: number; damage: number; w: number; h: number; score: number;
}> = {
  // Daggerman (Jack, Dec 22: replaces the archers): walks up to you at a normal pace and stabs
  dagger: { hp: 15, shield: 0, speed: 90, fastSpeed: 90, range: 26, fireEvery: 1.2, damage: 10, w: 40, h: 74, score: 25 },
  // Sword and shield: creeps in behind the shield and slashes up close; charges once the shield is gone
  sword: { hp: 75, shield: 50, speed: 42, fastSpeed: 185, range: 52, fireEvery: 1.3, damage: 30, w: 46, h: 76, score: 50 },
  // Horse knight: rides you down and runs you through with a lance
  horse: { hp: 150, shield: 0, speed: 130, fastSpeed: 130, range: 62, fireEvery: 1.6, damage: 20, w: 92, h: 104, score: 80 },
};
const PLAYER_MAX_HP = 100;
/** Jack, Dec 22 2026: every blaster bolt does 5, in both phases. */
const PLAYER_BOLT_DMG = 5;
/**
 * His wave of fire burns his own knights too (Jack, Nov 29 2026). Every knight
 * it rolls over catches fire and takes BURN_DMG over BURN_TIME seconds, to the
 * knight himself: it goes round a shield (the shield takes WAVE_SHIELD_DMG),
 * and on a horse it is the rider who burns.
 */
const BURN_DMG = 5;
const BURN_TIME = 2;
const WAVE_SHIELD_DMG = 10;
/** After knights land he waits this long before his next fire attack. */
const LANDING_GRACE = 2;
const SHOCKWAVE_DMG = 34;
const SHIELD_BREAK_HEAL = 25;
const CEILING_Y = 34;
/** Where the ceiling hatches are, as x of their centre. */
const HATCHES = [150, 290, 430, 560];
/** The waves, in order; after the last one it keeps sending the last two mixed. */
const WAVES: TrooperKind[][] = [
  ['dagger', 'dagger'],
  ['dagger', 'sword'],
  ['sword', 'horse'],
  ['dagger', 'sword', 'horse'],
];

interface Trooper {
  kind: TrooperKind;
  x: number; y: number; vy: number;
  hp: number; maxHp: number; shield: number;
  /** drop: falling from the hatch. land: crouched, not fighting yet. active: fighting. */
  state: 'drop' | 'land' | 'active';
  landT: number;
  shootTimer: number; phase: number; dir: number; hitFlash: number;
  /** Sword slash or lance thrust: wind-up and swing, 0..1. */
  strike: number; struck: boolean;
  shieldFlash: number;
  /** Seconds of burning left. */
  burn: number;
}
interface EnemyBolt { x: number; y: number; vx: number; alive: boolean; dmg: number }
interface Shockwave { x: number; y: number; w: number; h: number; hitCooldown: number; age: number; seed: number; burned: Trooper[] }

/** One spark, puff, foam fleck or ember. Everything that flies and fades. */
interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number;
  /** Gravity in px/s^2 (negative floats up). */
  g: number;
  /** Air drag per second, 0 keeps all speed. */
  drag: number;
  color: string;
  /** Drawn with additive blending, so overlapping sparks bloom. */
  glow: boolean;
  /** Grows as it fades (dust, mist) instead of shrinking (sparks). */
  grow?: boolean;
  /** Pulled toward a point each frame (embers into his palm). */
  pull?: { x: number; y: number; k: number };
}

const makePlayer = () => ({
  x: 120, y: GROUND_Y - PLAYER_H, vx: 0, vy: 0, onGround: true, dir: 1, invuln: 0, boltCooldown: 0,
  /** Stride clock; advances with distance walked, not time, so feet never skate. */
  walkPhase: 0,
  /** 0..1 squash from a landing, eased out. */
  land: 0,
  /** Muzzle flash timer. */
  muzzle: 0,
  /** Gun kick, eased out. */
  kick: 0,
  dustTimer: 0,
  /** Ferdi's health. */
  hp: PLAYER_MAX_HP,
  /** Guard broken by a sword knight: knocked back, cannot shoot. */
  stun: 0,
  /** Green flash after a heal. */
  healFlash: 0,
});

const makeVader = () => ({
  hp: VADER_MAX_HP, attackTimer: 1.5, windup: 0, handRaise: 0, hitFlash: 0, recoil: 0, offset: 0, walkDir: -1, walkPhase: 0,
  /** Where the glove is on screen, written by the renderer, read by the embers. */
  handX: 0, handY: 0,
  /** Stomp that calls the knights in: counts down from STOMP_TIME. */
  stomp: 0,
});
const STOMP_TIME = 1.1;
/** The Metal Mechanic is drawn at full size in metalDraw.ts and shrunk to fit here. */
const BOSS_SCALE = 0.8;
/** Seconds between reinforcement drops. */
const WAVE_EVERY = 13;

/**
 * Phase 2, Kai's design (Dec 20 2026), retuned with Jack (Dec 22): beaten,
 * the Metal Mechanic throws you into his furnace. Inside, he is a two-stack
 * steam boiler. This is Level 2 (Level 1 is the arena fight). The
 * floor is the fire itself and burns you, so you live on metal platforms
 * bolted to the wall. The firebox door puffs one smoke cloud at a time, flat
 * and dead straight across the room (jump it). One big lump of coal at a time drops into a gap
 * between the platforms (not on you), glows, and bursts into eight blocky
 * flaming shards that fly dead straight.
 * Every furnace attack waits at least ATTACK_GAP after the last one. Blaster
 * bolts do FURNACE_BOLT_DMG to the firebox door.
 */
const BOILER_MAX_HP = 200;
const FURNACE_BOLT_DMG = PLAYER_BOLT_DMG;
const FURNACE_INTRO = 2.4;
const BOILER_LEFT = 660;
/** Where the firebox door is, the only place a bolt hurts him. */
const DOOR = { x: 706, y: 345, r: 50 };
const SMOKE_SPEED = 250;
const SMOKE_R = 24;
const SMOKE_DMG = 15;
/** Seconds between smoke clouds and between coal drops. */
const SMOKE_EVERY = 2.3;
const COAL_EVERY = 3.4;
/** No furnace attack fires sooner than this after the previous one. */
const ATTACK_GAP = 0.6;
const COAL_R = 24;
const COAL_FUSE = 2.2;
const COAL_DMG = 15;
const SHARD_DMG = 10;
/** Jack, Dec 22: the shards lose 0.2 of their speed (was 300). */
const SHARD_SPEED = 240;
const FIRE_DMG = 10;
interface Platform { x: number; w: number; y: number }
/**
 * Bolted to the wall, they do not move. Four the same size, evenly spaced at
 * one height that lines a shot up with the door, with three gaps of fire
 * between them where the coal falls.
 */
const PLATFORM_Y = 370;
const PLATFORM_W = 110;
const PLATFORM_GAP = 57;
const makePlatforms = (): Platform[] =>
  [0, 1, 2, 3].map(i => ({ x: 30 + i * (PLATFORM_W + PLATFORM_GAP), w: PLATFORM_W, y: PLATFORM_Y }));
/** The middle of each gap between platforms: where the coal comes down. */
const COAL_GAPS = [0, 1, 2].map(i => 30 + PLATFORM_W + i * (PLATFORM_W + PLATFORM_GAP) + PLATFORM_GAP / 2);
interface Smoke { x: number; y: number; vx: number; vy: number; age: number; alive: boolean; seed: number }
interface Coal { x: number; y: number; vy: number; fuse: number; landed: boolean; alive: boolean; on: Platform | null; pad: Platform; spin: number; stopFuse?: () => void }
interface Shard { x: number; y: number; vx: number; vy: number; a: number; alive: boolean }
/** How long the furnace takes to blow apart before the victory screen (Jack, Dec 22). */
/**
 * The furnace's death (Jack, Dec 22: "make the end animation look better").
 * 0 to BIG: the camera leans in, steam screams out of the seams, rivets pop,
 * the door blows off (0.8), the stacks blow off (1.5), chain blasts speed up
 * and the iron bulges red-hot. BIG: one huge blast, shock rings, and the
 * boiler breaks into nine glowing plates that fly apart and drop into the
 * fire. After it: a burning wreck, a smoke column and FURNACE DESTROYED!
 */
const DEATH_T = 5.4;
const DEATH_BIG = 3.0;
interface Plate { x: number; y: number; w: number; h: number; vx: number; vy: number; rot: number; spin: number; sunk: boolean }
const makeBoiler = () => ({ plates: [] as Plate[], rings: [] as { r: number; life: number }[], dying: 0, blastTimer: 0, hp: BOILER_MAX_HP, smokeTimer: 2.2, coalTimer: 3.2, lock: 0, hitFlash: 0, puff: 0, door: 0 });

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x: number) => 1 - (1 - x) * (1 - x);
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

/** Cheap deterministic wobble for the wave's surface. */
const ripple = (u: number, t: number, seed: number) =>
  Math.sin(u * 17 - t * 11 + seed) * 0.5 + Math.sin(u * 31 + t * 7 + seed * 2.3) * 0.3 + Math.sin(u * 53 - t * 19) * 0.2;

export const StarWarsShooter = ({
  selectedCharacter,
  onBack,
  onChangeCharacter,
  onChangeMode,
}: StarWarsShooterProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isReady, setIsReady] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isVictory, setIsVictory] = useState(false);
  const [score, setScore] = useState(0);
  const [vaderHp, setVaderHp] = useState(VADER_MAX_HP);
  const [isTouch, setIsTouch] = useState(false);

  // Mutable game state in a ref so the loop can mutate without React re-renders.
  const stateRef = useRef({
    player: makePlayer(),
    bolts: [] as Bolt[],
    particles: [] as Particle[],
    shake: 0,
    shockwaves: [] as Shockwave[],
    troopers: [] as Trooper[],
    enemyBolts: [] as EnemyBolt[],
    trooperTimer: WAVE_EVERY,
    wave: 0,
    /** How open each ceiling hatch is, 0..1, and how long it stays open. */
    hatchOpen: HATCHES.map(() => 0),
    hatchHold: HATCHES.map(() => 0),
    /** Kinds waiting to drop when the stomp lands. */
    pendingWave: [] as TrooperKind[],
    vader: makeVader(),
    /** 1: the arena, 2: inside the furnace. */
    phase: 1 as 1 | 2,
    /** Seconds left of the throw into the furnace. */
    intro: 0,
    boiler: makeBoiler(),
    platforms: makePlatforms(),
    smokes: [] as Smoke[],
    coals: [] as Coal[],
    shards: [] as Shard[],
    /** The platform Ferdi is standing on, if any. */
    standing: null as Platform | null,
    score: 0,
    gameOver: false,
    victory: false,
    starField: Array.from({ length: 90 }, () => ({
      x: Math.random() * CANVAS_W,
      y: Math.random() * (GROUND_Y - 20),
      r: Math.random() * 1.6 + 0.4,
      tw: Math.random() * Math.PI * 2,
    })),
    keys: {} as Record<string, boolean>,
    touch: { left: false, right: false, jump: false, shoot: false } as TouchState,
    playerImg: null as HTMLImageElement | null,
    running: false,
    rafId: 0 as number,
    lastT: 0,
  });

  // Detect touch
  useEffect(() => {
    const check = () =>
      setIsTouch(
        typeof window !== 'undefined' &&
          ('ontouchstart' in window || window.matchMedia('(pointer: coarse)').matches),
      );
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const handleTouch = useCallback((s: TouchState) => {
    stateRef.current.touch = s;
  }, []);

  // Load sprites
  useEffect(() => {
    let cancelled = false;
    const load = (src: string) =>
      new Promise<HTMLImageElement>((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = src;
      });
    load(selectedCharacter.image_url)
      .then((p) => {
        if (cancelled) return;
        stateRef.current.playerImg = p;
        setIsReady(true);
      })
      .catch(() => setIsReady(true));
    return () => {
      cancelled = true;
    };
  }, [selectedCharacter]);

  // Keyboard
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      stateRef.current.keys[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(e.code)) e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => {
      stateRef.current.keys[e.code] = false;
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  const resetGame = useCallback(() => {
    const s = stateRef.current;
    s.player = makePlayer();
    s.bolts = [];
    s.particles = [];
    s.shake = 0;
    s.shockwaves = [];
    s.troopers = [];
    s.enemyBolts = [];
    s.trooperTimer = WAVE_EVERY;
    s.wave = 0;
    s.hatchOpen = HATCHES.map(() => 0);
    s.hatchHold = HATCHES.map(() => 0);
    s.pendingWave = [];
    s.vader = makeVader();
    s.phase = 1;
    s.intro = 0;
    s.boiler = makeBoiler();
    s.platforms = makePlatforms();
    s.smokes = [];
    s.coals = [];
    s.shards = [];
    s.standing = null;
    s.score = 0;
    s.gameOver = false;
    s.victory = false;
    setScore(0);
    setVaderHp(VADER_MAX_HP);
    setIsGameOver(false);
    setIsVictory(false);
  }, []);

  // Main loop
  useEffect(() => {
    if (!isStarted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const s = stateRef.current;
    s.running = true;
    s.lastT = performance.now();
    // Sound (Jack, Dec 22 2026): every hit, knight, wave and furnace has its own goofy voice.
    const sfx = holdGoofy();
    const at = (x: number) => ({ x, width: CANVAS_W });
    sfx?.room('arena');
    sfx?.march(1);

    const vaderBaseX = CANVAS_W - VADER_W * 0.5; // half sticks out
    const vaderScreenY = GROUND_Y - VADER_H + 40; // small ground overlap
    const vaderHitRight = CANVAS_W;
    /** Every way Ferdi gets hurt goes through here. */
    const hurt = (n: number, invuln: number) => {
      const pl = s.player;
      if (pl.invuln > 0 || s.gameOver) return false;
      pl.hp = Math.max(0, pl.hp - n);
      pl.invuln = invuln;
      sfx?.ouch(at(pl.x + PLAYER_W / 2), n >= 30);
      if (pl.hp <= 0 && !s.gameOver) {
        s.gameOver = true; s.running = false; setIsGameOver(true);
        sfx?.stopLoop('march', 0.3); sfx?.stopLoop('furnace', 1.5); sfx?.sadTrombone();
      }
      return true;
    };

    const emit = (pt: Partial<Particle> & { x: number; y: number }) => {
      if (s.particles.length > 700) return;
      const q = { vx: 0, vy: 0, life: 0.5, size: 3, g: 0, drag: 0, color: '#fff', glow: false, ...pt } as Particle;
      q.max = q.life;
      s.particles.push(q);
    };
    const sparks = (x: number, y: number, dirX: number, color: string, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(0, dirX) + Math.PI + (Math.random() - 0.5) * 2.2;
        const sp = 120 + Math.random() * 320;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.18 + Math.random() * 0.25,
          size: 1.5 + Math.random() * 2, g: 900, drag: 2, color, glow: true });
      }
      emit({ x, y, life: 0.08, size: 5, color: '#ffffff', glow: true, grow: true });
    };
    const dust = (x: number, y: number, n: number, spread: number, up: number) => {
      for (let i = 0; i < n; i++) {
        emit({ x: x + (Math.random() - 0.5) * spread, y: y - Math.random() * 3,
          vx: (Math.random() - 0.5) * 90, vy: -Math.random() * up,
          life: 0.35 + Math.random() * 0.35, size: 2 + Math.random() * 2.5, g: -20, drag: 3,
          color: 'rgba(150,120,130,0.4)', glow: false, grow: true });
      }
    };

    // ---- Phase 2: inside the furnace ----
    const intoFurnace = () => {
      if (s.phase === 2) return;
      s.phase = 2;
      s.intro = FURNACE_INTRO;
      s.troopers = []; s.enemyBolts = []; s.shockwaves = []; s.pendingWave = [];
      s.hatchOpen = HATCHES.map(() => 0); s.hatchHold = HATCHES.map(() => 0);
      s.boiler = makeBoiler();
      s.platforms = makePlatforms();
      s.smokes = []; s.coals = []; s.shards = [];
      s.standing = null;
      s.bolts = [];
      // thrown in from the left, landing on the grate
      const pl = s.player;
      pl.x = 60; pl.y = 120; pl.vx = 160; pl.vy = -200; pl.onGround = false; pl.invuln = FURNACE_INTRO + 0.6;
      // a little health back for the second round
      pl.hp = Math.min(PLAYER_MAX_HP, pl.hp + 30);
      s.shake = 0.6;
      s.score += 100; setScore(s.score);
      setVaderHp(BOILER_MAX_HP);
      sfx?.stopLoop('march', 0.3);
      sfx?.yoink();
      window.setTimeout(() => { if (!s.running || s.phase !== 2) return; sfx?.room('furnace'); sfx?.furnaceAmbience(); sfx?.march(2); }, 1900);
    };
    const hitBoiler = () => {
      const bo = s.boiler;
      bo.hp -= FURNACE_BOLT_DMG;
      bo.hitFlash = 0.25;
      sfx?.gong(at(DOOR.x));
      s.score += 10; setScore(s.score);
      setVaderHp(Math.max(0, bo.hp));
      if (bo.hp <= 0 && !s.victory) {
        // the boiler starts to blow apart: see furnaceDeath and the boiler's drawing
        for (let i = 0; i < 40; i++) {
          const a = Math.random() * Math.PI * 2, sp = 150 + Math.random() * 400;
          emit({ x: DOOR.x, y: DOOR.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 0.6 + Math.random() * 0.8,
            size: 2 + Math.random() * 4, g: 700, drag: 0.6, color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', glow: true });
        }
        for (const c of s.coals) c.stopFuse?.();
        s.smokes = []; s.coals = []; s.shards = [];
        bo.dying = 0.001;
        sfx?.stopLoop('march', 0.5);
        sfx?.steamScream(DEATH_BIG, at(780));
        sfx?.explosion(1, at(DOOR.x));
        s.shake = 0.5;
        s.score += 250; setScore(s.score);
        s.victory = true;
        s.player.invuln = DEATH_T + 1;
        window.setTimeout(() => { sfx?.stopLoop('furnace', 2); sfx?.fanfare(); }, DEATH_T * 1000 + 300);
        window.setTimeout(() => { s.running = false; setIsVictory(true); }, DEATH_T * 1000 + 600);
      }
    };
    /** Explosion helper for the furnace's death: a fireball, sparks and iron bits. */
    const blast = (x: number, y: number, size: number) => {
      sfx?.explosion(size, at(x));
      for (let i = 0; i < 14 * size; i++) {
        const a = Math.random() * Math.PI * 2, sp = (80 + Math.random() * 320) * size;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: 0.4 + Math.random() * 0.6,
          size: 2 + Math.random() * 4 * size, g: 500, drag: 0.8, color: ['#fff1b0', '#ffb347', '#ff5a1f', '#ff3a1a'][i % 4], glow: true });
      }
      for (let i = 0; i < 4 * size; i++) {
        const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 200, life: 1 + Math.random() * 0.6,
          size: 3 + Math.random() * 3, g: 900, drag: 0.3, color: '#4a4650', glow: false });
      }
      for (let i = 0; i < 3 * size; i++) emit({ x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 60,
        life: 1.2, size: 10 * size, g: -30, drag: 0.6, color: 'rgba(60,54,54,0.45)', glow: false, grow: true });
    };
    /** The furnace blowing apart, second by second (bo.dying counts up to DEATH_T). */
    const furnaceDeath = (dt: number) => {
      const bo = s.boiler;
      const before = bo.dying;
      bo.dying += dt;
      const k = bo.dying;
      const crossed = (at: number) => before < at && k >= at;
      if (k < DEATH_BIG) {
        // chain explosions across the body, faster and bigger as it goes
        bo.blastTimer -= dt;
        if (bo.blastTimer <= 0) {
          bo.blastTimer = Math.max(0.07, 0.34 - k * 0.09);
          blast(BOILER_LEFT + 30 + Math.random() * (CANVAS_W - BOILER_LEFT - 50), 140 + Math.random() * (GROUND_Y - 170), 0.5 + Math.min(1, k / DEATH_BIG) * 0.7);
          s.shake = Math.max(s.shake, 0.15 + k * 0.06);
        }
        // steam screaming out of the seams, more and more of it
        const jets = 1 + Math.floor(k * 2);
        for (let i = 0; i < jets; i++) {
          const by = [170, 250, 420][Math.floor(Math.random() * 3)] + 4;
          const bx = BOILER_LEFT + 10 + Math.random() * (CANVAS_W - BOILER_LEFT - 20);
          emit({ x: bx, y: by, vx: (bx < BOILER_LEFT + 40 ? -1 : (Math.random() - 0.5)) * 220, vy: -60 - Math.random() * 160, life: 0.5 + Math.random() * 0.4,
            size: 6 + Math.random() * 6, g: -60, drag: 1.4, color: 'rgba(235,235,240,0.55)', glow: false, grow: true });
        }
        // rivets popping out like bullets
        if (Math.random() < 0.25 + k * 0.15) {
          const by = [170, 250, 420][Math.floor(Math.random() * 3)] + 4;
          emit({ x: BOILER_LEFT + Math.random() * (CANVAS_W - BOILER_LEFT), y: by, vx: -200 - Math.random() * 400, vy: -100 - Math.random() * 300,
            life: 1.2, size: 2.5, g: 900, drag: 0.2, color: '#c9c6d2', glow: false });
          sfx?.rivet(at(BOILER_LEFT + Math.random() * (CANVAS_W - BOILER_LEFT)));
        }
      }
      // the firebox door blows off
      if (crossed(0.8)) { blast(DOOR.x, DOOR.y, 1.6); s.shake = Math.max(s.shake, 0.5); }
      if (k > 0.8 && k < DEATH_BIG) {
        // a jet of fire out of the open firebox
        for (let i = 0; i < 4; i++) emit({ x: DOOR.x - DOOR.r + 10, y: DOOR.y + (Math.random() - 0.5) * 40, vx: -300 - Math.random() * 300, vy: (Math.random() - 0.5) * 140,
          life: 0.35 + Math.random() * 0.3, size: 4 + Math.random() * 6, g: -120, drag: 1.2, color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', glow: true });
      }
      // the stacks blow off the top, each with a fireball
      if (crossed(1.5)) { sfx?.cork(at(748)); blast(748, 90, 1.3); blast(838, 90, 1.3); s.shake = Math.max(s.shake, 0.55); window.setTimeout(() => sfx?.cork(at(838)), 140); }
      // THE big one: shock rings, and the boiler breaks into plates
      if (crossed(DEATH_BIG)) {
        const cx = (BOILER_LEFT + CANVAS_W) / 2, cy = (120 + GROUND_Y) / 2;
        for (let i = 0; i < 6; i++) blast(BOILER_LEFT + 30 + Math.random() * 200, 150 + Math.random() * 280, 2.2);
        bo.rings = [{ r: 20, life: 1 }, { r: -60, life: 1.15 }, { r: -150, life: 1.3 }];
        const cols = 3, rows = 3, pw = (CANVAS_W - BOILER_LEFT) / cols, ph = (GROUND_Y - 120) / rows;
        bo.plates = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const x = BOILER_LEFT + (c + 0.5) * pw, y = 120 + (r + 0.5) * ph;
          bo.plates.push({ x, y, w: pw, h: ph, vx: (x - cx) * 3.2 - 120 - Math.random() * 160, vy: -260 - Math.random() * 380 + (y - cy) * 0.8,
            rot: 0, spin: (Math.random() - 0.5) * 9, sunk: false });
        }
        // a pillar of fire straight up where the boiler stood
        for (let i = 0; i < 60; i++) emit({ x: cx + (Math.random() - 0.5) * 160, y: GROUND_Y - Math.random() * 40, vx: (Math.random() - 0.5) * 120, vy: -500 - Math.random() * 500,
          life: 0.6 + Math.random() * 0.6, size: 6 + Math.random() * 8, g: 200, drag: 0.9, color: ['#fff1b0', '#ffb347', '#ff5a1f'][i % 3], glow: true });
        s.shake = 1.2;
      }
      if (k >= DEATH_BIG) {
        for (const ring of bo.rings) { ring.r += 1100 * dt; ring.life -= dt * 1.4; }
        bo.rings = bo.rings.filter(ring => ring.life > 0);
        for (const pl of bo.plates) {
          if (pl.sunk) continue;
          pl.vy += 900 * dt; pl.x += pl.vx * dt; pl.y += pl.vy * dt; pl.rot += pl.spin * dt;
          if (Math.random() < 0.5) emit({ x: pl.x, y: pl.y, vx: -pl.vx * 0.05, vy: -30, life: 0.5, size: 5, g: -40, drag: 1, color: 'rgba(60,54,54,0.4)', glow: false, grow: true });
          if (pl.y > GROUND_Y + 10) {
            pl.sunk = true;
            sfx?.plateSplash(at(pl.x));
            for (let i = 0; i < 16; i++) emit({ x: pl.x, y: GROUND_Y, vx: (Math.random() - 0.5) * 300, vy: -150 - Math.random() * 300, life: 0.6 + Math.random() * 0.4,
              size: 2 + Math.random() * 3, g: 700, drag: 0.5, color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', glow: true });
            s.shake = Math.max(s.shake, 0.2);
          }
        }
        // the wreck burns: flames and a smoke column where the boiler stood
        for (let i = 0; i < 3; i++) emit({ x: BOILER_LEFT + Math.random() * (CANVAS_W - BOILER_LEFT), y: GROUND_Y - 30 - Math.random() * 40, vx: (Math.random() - 0.5) * 40, vy: -140 - Math.random() * 120,
          life: 0.5 + Math.random() * 0.4, size: 5 + Math.random() * 6, g: -80, drag: 1, color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', glow: true });
        if (Math.random() < 0.6) emit({ x: BOILER_LEFT + 60 + Math.random() * 180, y: GROUND_Y - 80, vx: -20 + (Math.random() - 0.5) * 40, vy: -70 - Math.random() * 50,
          life: 2.2, size: 16, g: -20, drag: 0.4, color: 'rgba(40,36,38,0.5)', glow: false, grow: true });
      }
    };
    const furnaceUpdate = (dt: number, t: number) => {
      const p = s.player;
      const bo = s.boiler;
      if (bo.hitFlash > 0) bo.hitFlash -= dt;
      bo.puff = Math.max(0, bo.puff - dt * 2);
      bo.door = Math.max(0, bo.door - dt * 1.5);
      // bolts into the firebox door
      for (const b of s.bolts) {
        if (!b.alive || s.victory) continue;
        if (Math.hypot(b.x - DOOR.x, b.y - DOOR.y) < DOOR.r) {
          b.alive = false;
          sparks(b.x, b.y, b.vx, '#ffd27a', 14);
          s.shake = Math.max(s.shake, 0.1);
          hitBoiler();
        } else if (b.x > BOILER_LEFT + 10) {
          // anywhere else on the boiler just clangs off the iron
          b.alive = false;
          sfx?.tink(at(b.x));
          sparks(b.x, b.y, b.vx, '#c9c9d4', 6);
        }
      }
      s.bolts = s.bolts.filter(b => b.alive);
      if (s.boiler.dying > 0) furnaceDeath(dt);
      if (s.intro > 0 || s.victory) return;
      // One attack at a time: nothing fires within ATTACK_GAP of the last shot.
      bo.lock = Math.max(0, bo.lock - dt);
      bo.smokeTimer -= dt;
      bo.coalTimer -= dt;
      if (bo.smokeTimer <= 0 && bo.lock <= 0) {
        // One smoke cloud, flat out of the door and dead straight across the
        // room until it leaves the screen. It never aims at you or follows a
        // jump, so jump it (Jack, Dec 22).
        bo.smokeTimer = SMOKE_EVERY;
        bo.lock = ATTACK_GAP;
        bo.door = 1;
        bo.puff = 1;
        s.smokes.push({ x: DOOR.x - DOOR.r, y: DOOR.y, vx: -SMOKE_SPEED, vy: 0, age: 0, alive: true, seed: Math.random() * 10 });
        sfx?.puff(at(DOOR.x));
      }
      for (const sm of s.smokes) {
        sm.age += dt;
        sm.x += sm.vx * dt; sm.y += sm.vy * dt;
        if (sm.x < -60 || sm.y < -60 || sm.y > CANVAS_H + 60) sm.alive = false;
        const r = SMOKE_R * Math.min(1, 0.5 + sm.age * 2);
        if (sm.alive && p.invuln <= 0 && sm.x + r > p.x && sm.x - r < p.x + PLAYER_W && sm.y + r > p.y && sm.y - r < p.y + PLAYER_H) {
          if (hurt(SMOKE_DMG, 0.8)) { sm.alive = false; dust(sm.x, sm.y, 10, 30, 40); sfx?.cough(at(sm.x)); }
        }
        if (Math.random() < 0.3) emit({ x: sm.x + (Math.random() - 0.5) * 20, y: sm.y + (Math.random() - 0.5) * 20, vx: -sm.vx * 0.1, vy: -20,
          life: 0.5, size: 5, g: -30, drag: 1, color: 'rgba(70,64,64,0.35)', glow: false, grow: true });
      }
      s.smokes = s.smokes.filter(sm => sm.alive);
      // Coal down the chute: big lumps that land, glow, and burst into eight.
      if (bo.coalTimer <= 0 && bo.lock <= 0) {
        bo.coalTimer = COAL_EVERY;
        bo.lock = ATTACK_GAP;
        // one big lump, down into one of the gaps between the platforms, never aimed at Ferdi
        const x = COAL_GAPS[Math.floor(Math.random() * COAL_GAPS.length)];
        s.coals.push({ x, y: CEILING_Y - 20, vy: 60, fuse: COAL_FUSE, landed: false, alive: true, on: null,
          pad: { x: x - COAL_R, w: COAL_R * 2, y: 0 }, spin: Math.random() * 6 });
        sfx?.coalDrop(at(x));
      }
      for (const c of s.coals) {
        if (!c.landed) {
          c.vy += GRAVITY * 0.6 * dt;
          const before = c.y;
          c.y += c.vy * dt;
          for (const pf of s.platforms) {
            if (c.x > pf.x && c.x < pf.x + pf.w && before + COAL_R <= pf.y && c.y + COAL_R >= pf.y - 2) { c.y = pf.y - COAL_R; c.landed = true; c.on = pf; }
          }
          // in the fire it sits half sunk, a stepping stone that will not last
          if (!c.landed && c.y >= GROUND_Y - COAL_R * 0.7) { c.y = GROUND_Y - COAL_R * 0.7; c.landed = true; }
          if (c.landed) {
            s.shake = Math.max(s.shake, 0.08); dust(c.x, c.y + COAL_R, 6, 24, 40);
            sfx?.coalLand(!c.on, at(c.x));
            c.stopFuse = sfx?.fuse(COAL_FUSE, at(c.x));
          }
          if (!c.landed && p.invuln <= 0 && Math.abs(c.x - (p.x + PLAYER_W / 2)) < PLAYER_W / 2 + COAL_R * 0.8 && c.y + COAL_R > p.y && c.y - COAL_R < p.y + PLAYER_H * 0.6) {
            if (hurt(COAL_DMG, 0.8)) c.alive = false;
          }
        } else {
          c.fuse -= dt;
          if (c.fuse <= 0) {
            c.alive = false;
            sfx?.coalBurst(at(c.x));
            if (s.standing === c.pad) { s.standing = null; p.onGround = false; }
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              s.shards.push({ x: c.x, y: c.y, vx: Math.cos(a) * SHARD_SPEED, vy: Math.sin(a) * SHARD_SPEED, a, alive: true });
            }
            for (let i = 0; i < 14; i++) emit({ x: c.x, y: c.y, vx: (Math.random() - 0.5) * 300, vy: -Math.random() * 300, life: 0.4,
              size: 2 + Math.random() * 2, g: 600, drag: 1, color: '#ff7a1a', glow: true });
            s.shake = Math.max(s.shake, 0.14);
          }
        }
        c.pad.x = c.x - COAL_R * 0.9; c.pad.w = COAL_R * 1.8; c.pad.y = c.y - COAL_R * 0.8;
      }
      s.coals = s.coals.filter(c => c.alive);
      for (const sh of s.shards) {
        // dead straight, no gravity, until they leave the box
        sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        if (sh.x < -20 || sh.x > BOILER_LEFT + 20 || sh.y < CEILING_Y - 10 || sh.y > GROUND_Y + 10) sh.alive = false;
        if (sh.alive && p.invuln <= 0 && sh.x > p.x && sh.x < p.x + PLAYER_W && sh.y > p.y && sh.y < p.y + PLAYER_H) {
          if (hurt(SHARD_DMG, 0.6)) { sh.alive = false; sparks(sh.x, sh.y, sh.vx, '#ff9a3a', 6); }
        }
        if (Math.random() < 0.4) emit({ x: sh.x, y: sh.y, life: 0.25, size: 1.6, g: -40, color: '#ff8a2a', glow: true });
      }
      s.shards = s.shards.filter(sh => sh.alive);
      // the stacks breathe
      if (Math.random() < dt * (bo.puff > 0 ? 30 : 6)) {
        for (const sx of [748, 838]) emit({ x: sx + (Math.random() - 0.5) * 14, y: 70, vx: (Math.random() - 0.5) * 20, vy: -40 - Math.random() * 40,
          life: 1.2, size: 7, g: -20, drag: 0.6, color: 'rgba(90,84,84,0.35)', glow: false, grow: true });
      }
      void t;
    };
    /** After the big blast: plates flying, a burnt stump, shock rings. */
    const drawWreck = (t: number) => {
      const bo = s.boiler;
      // the stump: jagged black iron glowing at the breaks
      ctx.save();
      ctx.fillStyle = '#1c1a1e';
      ctx.beginPath(); ctx.moveTo(BOILER_LEFT + 10, GROUND_Y);
      for (let x = BOILER_LEFT + 10, i = 0; x <= CANVAS_W; x += 24, i++) ctx.lineTo(x, GROUND_Y - 40 - ((i * 37) % 50));
      ctx.lineTo(CANVAS_W, GROUND_Y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `rgba(255,${150 + Math.round(Math.sin(t * 12) * 40)},60,0.9)`; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
      // the plates, red-hot iron with rivets, tumbling
      for (const pl of bo.plates) {
        if (pl.sunk) continue;
        ctx.save();
        ctx.translate(pl.x, pl.y); ctx.rotate(pl.rot);
        const g = ctx.createLinearGradient(-pl.w / 2, 0, pl.w / 2, 0);
        g.addColorStop(0, '#5a4a4a'); g.addColorStop(0.5, '#8a5a4a'); g.addColorStop(1, '#3a2a2a');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-pl.w / 2, -pl.h / 2); ctx.lineTo(pl.w * 0.1, -pl.h / 2 - 8); ctx.lineTo(pl.w / 2, -pl.h / 2 + 4);
        ctx.lineTo(pl.w / 2 - 6, pl.h / 2); ctx.lineTo(-pl.w * 0.2, pl.h / 2 + 6); ctx.lineTo(-pl.w / 2 + 4, pl.h / 2 - 4); ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ff7a2a'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = '#c9c6d2';
        for (let x = -pl.w / 2 + 12; x < pl.w / 2 - 8; x += 22) { ctx.beginPath(); ctx.arc(x, 0, 2.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      // shock rings
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cx = (BOILER_LEFT + CANVAS_W) / 2, cy = (120 + GROUND_Y) / 2;
      for (const ring of bo.rings) {
        if (ring.r <= 0) continue;
        ctx.strokeStyle = `rgba(255,210,140,${Math.max(0, ring.life) * 0.8})`;
        ctx.lineWidth = 6 + ring.life * 10;
        ctx.beginPath(); ctx.arc(cx, cy, ring.r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    };
    /** The firebox door, blown off its hinges and spinning away. */
    const drawDoorFlying = (dk: number) => {
      if (dk <= 0.8 || dk > 2.6) return;
      const f = dk - 0.8;
      ctx.save();
      ctx.translate(DOOR.x - 340 * f, DOOR.y - 300 * f + 600 * f * f);
      ctx.rotate(-f * 9);
      ctx.fillStyle = '#4a4650';
      ctx.beginPath(); ctx.arc(0, 0, DOOR.r - 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a181c'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = 'rgba(255,140,40,0.85)';
      for (let i = -2; i <= 2; i++) ctx.fillRect(-22, i * 9 - 2, 44, 4);
      ctx.restore();
    };
    const drawFurnace = (t: number) => {
      // brick walls lit from below by the fire
      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bg.addColorStop(0, '#1a0703'); bg.addColorStop(0.6, '#4a1405'); bg.addColorStop(1, '#a8360a');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      for (let y = 0, row = 0; y < GROUND_Y; y += 28, row++) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); ctx.stroke();
        for (let x = (row % 2) * 30; x < CANVAS_W; x += 60) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 28); ctx.stroke(); }
      }
      // heat shimmer glow over the grate
      const hg = ctx.createLinearGradient(0, GROUND_Y - 160, 0, GROUND_Y);
      hg.addColorStop(0, 'rgba(255,120,30,0)'); hg.addColorStop(1, `rgba(255,140,40,${0.35 + Math.sin(t * 4) * 0.08})`);
      ctx.fillStyle = hg; ctx.fillRect(0, GROUND_Y - 160, CANVAS_W, 160);
      // the coal chute in the ceiling
      ctx.fillStyle = '#120604'; ctx.fillRect(0, 0, BOILER_LEFT, CEILING_Y);
      ctx.fillStyle = 'rgba(255,120,40,0.4)'; ctx.fillRect(0, CEILING_Y - 2, BOILER_LEFT, 2);
      // the floor is the fire itself: a bed of white-hot embers
      const bed = ctx.createLinearGradient(0, GROUND_Y - 10, 0, CANVAS_H);
      bed.addColorStop(0, '#ffcf5a'); bed.addColorStop(0.35, '#ff6a1a'); bed.addColorStop(1, '#7a1404');
      ctx.fillStyle = bed; ctx.fillRect(0, GROUND_Y - 6, CANVAS_W, CANVAS_H - GROUND_Y + 6);
      for (let x = 0; x < CANVAS_W; x += 26) {
        const f = 0.5 + 0.5 * Math.sin(t * 6 + x * 0.21);
        ctx.fillStyle = `rgba(60,12,4,${0.35 + 0.25 * f})`;
        ctx.beginPath(); ctx.ellipse(x + 13, GROUND_Y + 22 + (x % 3) * 9, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
      }
      // the metal platforms, bolted into the brick on iron brackets
      for (const pf of s.platforms) {
        // brackets: a diagonal strut from each end down to a wall plate
        for (const bx of [pf.x + 16, pf.x + pf.w - 16]) {
          ctx.strokeStyle = '#2a262c'; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(bx, pf.y + 14); ctx.lineTo(bx, pf.y + 52); ctx.stroke();
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(bx + (bx < pf.x + pf.w / 2 ? 22 : -22), pf.y + 14); ctx.lineTo(bx, pf.y + 44); ctx.stroke();
          ctx.fillStyle = '#3a363c'; ctx.fillRect(bx - 8, pf.y + 44, 16, 14);
          ctx.fillStyle = '#b8b4c0';
          ctx.beginPath(); ctx.arc(bx - 3, pf.y + 48, 2.2, 0, Math.PI * 2); ctx.arc(bx + 3, pf.y + 54, 2.2, 0, Math.PI * 2); ctx.fill();
        }
        const under = ctx.createLinearGradient(0, pf.y, 0, pf.y + 16);
        under.addColorStop(0, '#6d6a72'); under.addColorStop(1, '#c0501a');
        ctx.fillStyle = under; ctx.fillRect(pf.x, pf.y, pf.w, 16);
        ctx.fillStyle = '#9a97a2'; ctx.fillRect(pf.x, pf.y, pf.w, 4);
        ctx.strokeStyle = '#1a181c'; ctx.lineWidth = 2; ctx.strokeRect(pf.x, pf.y, pf.w, 16);
        // big nail heads, hammered through
        for (let x = pf.x + 9; x < pf.x + pf.w - 4; x += 20) {
          ctx.fillStyle = '#2a262c'; ctx.beginPath(); ctx.arc(x, pf.y + 9, 3.4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#d4d0dc'; ctx.beginPath(); ctx.arc(x - 1, pf.y + 8, 1.4, 0, Math.PI * 2); ctx.fill();
        }
      }
      // The boiler: the Mechanic's furnace body, two stacks, the firebox door.
      const bo = s.boiler;
      const dk = bo.dying;
      ctx.save();
      if (dk >= DEATH_BIG) { ctx.restore(); drawWreck(t); return drawDoorFlying(dk); }
      if (dk > 0) {
        // shuddering harder and swelling with pressure as it tears itself apart
        const amp = Math.min(1, dk / 1.5) * 8;
        ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
        const swell = 1 + (dk / DEATH_BIG) ** 2 * 0.05 + Math.sin(dk * 30) * 0.006 * dk;
        const cx = (BOILER_LEFT + CANVAS_W) / 2, cy = GROUND_Y;
        ctx.translate(cx, cy); ctx.scale(swell, swell); ctx.translate(-cx, -cy);
      }
      if (bo.hitFlash > 0 && dk <= 0) ctx.globalAlpha = 0.6 + Math.sin(t * 40) * 0.4;
      const body = ctx.createLinearGradient(BOILER_LEFT, 0, CANVAS_W, 0);
      body.addColorStop(0, '#3a3840'); body.addColorStop(0.4, '#6a6772'); body.addColorStop(1, '#2a282e');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(BOILER_LEFT, GROUND_Y); ctx.lineTo(BOILER_LEFT, 170);
      ctx.quadraticCurveTo(BOILER_LEFT, 120, BOILER_LEFT + 60, 120); ctx.lineTo(CANVAS_W, 120); ctx.lineTo(CANVAS_W, GROUND_Y); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1a181c'; ctx.lineWidth = 3; ctx.stroke();
      // bands and rivets
      for (const by of [170, 250, 420]) {
        ctx.fillStyle = '#2a282e'; ctx.fillRect(BOILER_LEFT, by, CANVAS_W - BOILER_LEFT, 8);
        ctx.fillStyle = '#9a97a2';
        for (let x = BOILER_LEFT + 10; x < CANVAS_W; x += 22) { ctx.beginPath(); ctx.arc(x, by + 4, 2.2, 0, Math.PI * 2); ctx.fill(); }
      }
      // the two stacks (blown off and tumbling once it is dying)
      for (const [i, sx] of [748, 838].entries()) {
        const f = dk > 1.5 ? dk - 1.5 : 0;
        ctx.save();
        if (f > 0) {
          const dir = i === 0 ? -1 : 1;
          ctx.translate(sx + dir * 160 * f, 98 - 380 * f + 520 * f * f);
          ctx.rotate(dir * f * 5);
          ctx.translate(-sx, -98);
        }
        ctx.fillStyle = '#2f2d33'; ctx.fillRect(sx - 18, 70, 36, 56);
        ctx.fillStyle = '#4a4752'; ctx.fillRect(sx - 24, 62, 48, 12);
        ctx.restore();
      }
      if (dk > 0) {
        // glowing cracks spreading over the iron, and the iron going red-hot
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,70,10,${Math.min(0.6, dk * 0.2)})`;
        ctx.fillRect(BOILER_LEFT, 120, CANVAS_W - BOILER_LEFT, GROUND_Y - 120);
        ctx.strokeStyle = `rgba(255,${180 + Math.round(Math.sin(t * 30) * 40)},80,0.95)`;
        ctx.lineWidth = 3;
        const n = Math.min(14, Math.floor(dk * 5));
        for (let c = 0; c < n; c++) {
          let x = BOILER_LEFT + 20 + ((c * 73) % (CANVAS_W - BOILER_LEFT - 40)), y = 140 + ((c * 131) % 260);
          ctx.beginPath(); ctx.moveTo(x, y);
          for (let j = 0; j < 4; j++) { x += ((c + j) % 2 ? 14 : -10); y += 18; ctx.lineTo(x, y); }
          ctx.stroke();
        }
        ctx.restore();
      }
      // eyes on the boiler, glaring like the Mechanic's
      const glare = dk > DEATH_BIG - 0.4 ? (Math.sin(t * 50) > 0 ? '#ffffff' : '#1a1416') : dk > 0 ? (Math.sin(t * 25) > 0 ? '#ffffff' : '#ff3a1a') : bo.hitFlash > 0 ? '#ffffff' : bo.hp < BOILER_MAX_HP * 0.4 ? '#ff3a1a' : '#ffb347';
      ctx.fillStyle = glare;
      ctx.beginPath(); ctx.ellipse(730, 205, 18, 9, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(800, 205, 18, 9, 0.2, 0, Math.PI * 2); ctx.fill();
      // the firebox door, opening as it puffs; the fire inside is the target
      const open = dk > 0.8 ? 1 : easeOut(bo.door);
      const fireG = ctx.createRadialGradient(DOOR.x, DOOR.y, 4, DOOR.x, DOOR.y, DOOR.r);
      fireG.addColorStop(0, '#fff1b0'); fireG.addColorStop(0.5, '#ff8a1a'); fireG.addColorStop(1, '#8a1a04');
      ctx.fillStyle = fireG;
      ctx.beginPath(); ctx.arc(DOOR.x, DOOR.y, DOOR.r, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      if (dk > 0.8) {
        // blown off its hinges, spinning away across the furnace
        const f = dk - 0.8;
        ctx.translate(DOOR.x - 340 * f, DOOR.y - 300 * f + 600 * f * f);
        ctx.rotate(-f * 9);
        ctx.translate(DOOR.r, 0);
      } else {
        ctx.translate(DOOR.x + DOOR.r, DOOR.y);
        ctx.scale(1 - open * 0.75, 1);
      }
      ctx.fillStyle = '#4a4650';
      ctx.beginPath(); ctx.arc(-DOOR.r, 0, DOOR.r - 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a181c'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = 'rgba(255,140,40,0.85)';
      for (let i = -2; i <= 2; i++) ctx.fillRect(-DOOR.r - 22, i * 9 - 2, 44, 4);
      ctx.restore();
      ctx.strokeStyle = '#1a181c'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(DOOR.x, DOOR.y, DOOR.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    };
    const drawFurnaceHazards = (t: number) => {
      // coal: big black lumps you can stand on, glowing hotter as the fuse runs out
      for (const c of s.coals) {
        const k = c.landed ? 1 - c.fuse / COAL_FUSE : 0;
        const hot = k * k;
        ctx.save();
        ctx.translate(c.x, c.y);
        if (c.landed && k > 0.6) ctx.translate((Math.random() - 0.5) * 6 * (k - 0.6), 0);
        ctx.fillStyle = '#161210';
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + c.spin, r = COAL_R * (0.86 + ((i * 37) % 7) / 30);
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r * 0.85); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.85);
        }
        ctx.closePath(); ctx.fill();
        // a flat top to stand on, and the cracks that split it eight ways
        ctx.fillStyle = '#2c2622'; ctx.fillRect(-COAL_R * 0.85, -COAL_R * 0.82, COAL_R * 1.7, 4);
        ctx.strokeStyle = `rgba(255,${Math.round(110 + 120 * hot)},40,${0.15 + 0.85 * hot})`;
        ctx.lineWidth = 1.5 + 2 * hot;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * COAL_R * 0.75, Math.sin(a) * COAL_R * 0.65); }
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,${Math.round(90 + 120 * hot)},30,${0.15 + 0.6 * hot})`;
        ctx.beginPath(); ctx.arc(0, 0, COAL_R * (0.4 + 0.5 * hot), 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // shards: burning splinters pointing the way they fly
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const sh of s.shards) {
        ctx.save();
        ctx.translate(sh.x, sh.y); ctx.rotate(sh.a);
        ctx.fillStyle = 'rgba(255,90,20,0.55)';
        ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(0, -6); ctx.lineTo(10, 0); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd27a';
        ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(0, -3); ctx.lineTo(8, 0); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      // smoke clouds: lumpy grey puffs with a hot core
      for (const sm of s.smokes) {
        const r = SMOKE_R * Math.min(1, 0.5 + sm.age * 2);
        ctx.save();
        ctx.translate(sm.x, sm.y);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + sm.seed + t * 1.5;
          ctx.fillStyle = i % 2 ? 'rgba(95,88,90,0.92)' : 'rgba(70,64,66,0.92)';
          ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.45, r * 0.62, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,120,40,0.35)';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // the furnace's last moment: a white flash, a dark vignette, then the words
      const dk = s.boiler.dying;
      if (dk >= DEATH_BIG) {
        const f = dk - DEATH_BIG;
        ctx.save();
        ctx.fillStyle = `rgba(255,244,220,${Math.max(0, 0.95 - f * 2.2)})`;
        ctx.fillRect(-40, -40, CANVAS_W + 80, CANVAS_H + 80);
        const vg = ctx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 120, CANVAS_W / 2, CANVAS_H / 2, CANVAS_W * 0.7);
        vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${Math.min(0.55, f * 0.5)})`);
        ctx.fillStyle = vg; ctx.fillRect(-40, -40, CANVAS_W + 80, CANVAS_H + 80);
        const tf = f - 0.5;
        if (tf > 0) {
          // slams in big, settles with a bounce
          const pop = tf < 0.35 ? 2.2 - (tf / 0.35) * 1.3 : 0.9 + 0.1 * Math.min(1, (tf - 0.35) / 0.2) + Math.sin(Math.min(1, (tf - 0.35) / 0.4) * Math.PI) * 0.06;
          ctx.globalAlpha = Math.min(1, tf * 4);
          ctx.translate(CANVAS_W / 2, CANVAS_H / 2 - 30); ctx.scale(pop, pop);
          ctx.textAlign = 'center';
          ctx.font = 'bold 54px sans-serif';
          ctx.lineWidth = 10; ctx.strokeStyle = '#2a0a00'; ctx.lineJoin = 'round';
          ctx.strokeText('FURNACE DESTROYED!', 0, 0);
          const tg = ctx.createLinearGradient(0, -40, 0, 10);
          tg.addColorStop(0, '#fff6c8'); tg.addColorStop(0.5, '#ffd27a'); tg.addColorStop(1, '#ff7a1a');
          ctx.fillStyle = tg;
          ctx.fillText('FURNACE DESTROYED!', 0, 0);
          if (tf > 0.6) {
            ctx.globalAlpha = Math.min(1, (tf - 0.6) * 3);
            ctx.font = 'bold 22px sans-serif';
            ctx.lineWidth = 5; ctx.strokeText('The Metal Mechanic is scrap   +250', 0, 44);
            ctx.fillStyle = '#ffffff'; ctx.fillText('The Metal Mechanic is scrap   +250', 0, 44);
          }
          ctx.textAlign = 'left';
        }
        ctx.restore();
      }
      // the floor's flames lick up in front of everything: it really burns
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let x = -10; x < BOILER_LEFT + 20; x += 18) {
        const f = Math.sin(t * 9 + x * 0.37) * 0.5 + Math.sin(t * 13 + x * 0.11) * 0.5;
        const h = 26 + f * 14 + (Math.sin(x * 1.7) + 1) * 6;
        ctx.fillStyle = 'rgba(255,90,20,0.55)';
        ctx.beginPath(); ctx.moveTo(x - 11, GROUND_Y + 4); ctx.quadraticCurveTo(x - 6, GROUND_Y - h * 0.5, x + Math.sin(t * 6 + x) * 4, GROUND_Y - h);
        ctx.quadraticCurveTo(x + 6, GROUND_Y - h * 0.5, x + 11, GROUND_Y + 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,210,90,0.45)';
        ctx.beginPath(); ctx.moveTo(x - 5, GROUND_Y + 4); ctx.quadraticCurveTo(x, GROUND_Y - h * 0.55, x + 5, GROUND_Y + 4); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    };

    const step = (now: number) => {
      if (!s.running) return;
      const dt = Math.min((now - s.lastT) / 1000, 0.05);
      s.lastT = now;
      const vaderScreenX = vaderBaseX + s.vader.offset;
      const vaderHitLeft = vaderScreenX + 30;

      // ---- Input ----
      const K = s.keys;
      const T = s.touch;
      const left = K['ArrowLeft'] || K['KeyA'] || T.left;
      const right = K['ArrowRight'] || K['KeyD'] || T.right;
      const jump = K['ArrowUp'] || K['KeyW'] || K['Space'] || T.jump;
      const shoot = K['KeyX'] || K['KeyZ'] || K['ControlLeft'] || K['ControlRight'] || T.shoot;

      const p = s.player;
      if (s.intro > 0) {
        // Being thrown into the furnace: no control until you land inside.
        s.intro -= dt;
        if (s.intro <= 0) s.intro = 0;
      }
      if (s.intro > 0) p.vx *= 0.9;
      else if (p.stun > 0.25) p.vx *= 0.9; // still sliding from the bash
      else if (left) { p.vx = -MOVE_SPEED; p.dir = -1; }
      else if (right) { p.vx = MOVE_SPEED; p.dir = 1; }
      else p.vx *= 0.75;

      if (s.phase === 2 && s.standing && p.onGround && (K['ArrowDown'] || K['KeyS'])) {
        // drop through the platform you are on
        s.standing = null; p.onGround = false; p.y += 6;
      }
      if (jump && p.onGround && s.intro <= 0) {
        s.standing = null;
        p.vy = JUMP_V; p.onGround = false;
        dust(p.x + PLAYER_W / 2, GROUND_Y, 6, 26, 60);
        sfx?.jump(at(p.x + PLAYER_W / 2));
      }

      // Shooting
      p.boltCooldown -= dt;
      if (p.muzzle > 0) p.muzzle -= dt;
      p.kick = Math.max(0, p.kick - dt * 9);
      if (p.stun > 0) p.stun -= dt;
      if (p.healFlash > 0) p.healFlash -= dt;
      if (shoot && p.boltCooldown <= 0 && p.stun <= 0 && s.intro <= 0) {
        p.boltCooldown = BOLT_COOLDOWN;
        p.muzzle = 0.07;
        p.kick = 1;
        const mx = p.dir > 0 ? p.x + PLAYER_W + 4 : p.x - 4;
        const my = p.y + PLAYER_H * 0.42;
        s.bolts.push({ x: mx, y: my, vx: BOLT_SPEED * p.dir, alive: true });
        sfx?.pew(at(mx));
        // a few hot flecks leave the muzzle with the bolt
        for (let i = 0; i < 4; i++) {
          emit({ x: mx, y: my, vx: p.dir * (150 + Math.random() * 200), vy: (Math.random() - 0.5) * 140,
            life: 0.1 + Math.random() * 0.1, size: 1.4, g: 300, drag: 4, color: '#d4ff7a', glow: true });
        }
        // and a breath of smoke drifts up off the barrel
        emit({ x: mx, y: my, vx: p.dir * 30, vy: -25, life: 0.5, size: 4, g: -40, drag: 2,
          color: 'rgba(200,220,190,0.25)', glow: false, grow: true });
      }

      // ---- Physics ----
      const feetBefore = p.y + PLAYER_H;
      if (s.phase === 2 && s.standing) {
        // platforms are bolted down; a coal lump can burst out from under you
        const pf = s.standing;
        const cx = p.x + PLAYER_W / 2;
        if (cx < pf.x - 6 || cx > pf.x + pf.w + 6) { s.standing = null; p.onGround = false; }
        else { p.y = pf.y - PLAYER_H; p.vy = 0; }
      }
      if (!s.standing) p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      if (!s.standing) p.y += p.vy * dt;
      if (p.x < 20) p.x = 20;
      const wallX = s.phase === 2 ? BOILER_LEFT - 12 : CANVAS_W - VADER_W * 0.35;
      if (p.x + PLAYER_W > wallX) p.x = wallX - PLAYER_W;
      if (s.phase === 2 && !s.standing && p.vy >= 0) {
        const cx = p.x + PLAYER_W / 2;
        for (const pf of [...s.platforms, ...s.coals.filter(c => c.landed).map(c => c.pad)]) {
          // land on top from above
          if (cx >= pf.x - 4 && cx <= pf.x + pf.w + 4 && feetBefore <= pf.y + 10 && p.y + PLAYER_H >= pf.y) {
            if (!p.onGround) {
              p.land = Math.min(1, p.vy / 900);
              dust(cx, pf.y, 4, 30, 40);
              sfx?.land(p.land, at(cx));
            }
            s.standing = pf; p.y = pf.y - PLAYER_H; p.vy = 0; p.onGround = true;
            break;
          }
        }
      }
      if (s.phase === 2 && !s.standing && p.y + PLAYER_H >= GROUND_Y - 4 && s.intro <= 0 && !s.victory) {
        // the fire floor: it burns and throws you back up
        p.y = GROUND_Y - 4 - PLAYER_H;
        p.vy = JUMP_V * 0.9; p.onGround = false;
        sfx?.hotFoot(at(p.x + PLAYER_W / 2));
        if (p.invuln <= 0) hurt(FIRE_DMG, 0.7);
        for (let i = 0; i < 10; i++) emit({ x: p.x + Math.random() * PLAYER_W, y: GROUND_Y - 6, vx: (Math.random() - 0.5) * 120, vy: -120 - Math.random() * 200,
          life: 0.4 + Math.random() * 0.3, size: 2 + Math.random() * 2, g: -60, drag: 1, color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1a', glow: true });
      }
      if (!s.standing && p.y + PLAYER_H >= GROUND_Y) {
        if (!p.onGround) {
          // landing: squash scales with how hard you came down
          p.land = Math.min(1, p.vy / 900);
          dust(p.x + PLAYER_W / 2, GROUND_Y, 5 + Math.round(p.land * 6), 34, 50);
          sfx?.land(p.land, at(p.x + PLAYER_W / 2));
        }
        p.y = GROUND_Y - PLAYER_H;
        p.vy = 0;
        p.onGround = true;
      }
      p.land = Math.max(0, p.land - dt * 5);
      if (p.invuln > 0) p.invuln -= dt;
      // stride: one full step cycle every ~70 px of ground covered
      if (p.onGround && Math.abs(p.vx) > 30) {
        p.walkPhase += (Math.abs(p.vx) * dt) / 70 * Math.PI * 2;
        p.dustTimer -= dt;
        if (p.dustTimer <= 0) {
          p.dustTimer = 0.16;
          dust(p.x + PLAYER_W / 2 - p.dir * 12, GROUND_Y, 1, 8, 25);
        }
      } else {
        // settle the stride back to a standing pose rather than freezing mid-step
        const k = Math.round(p.walkPhase / Math.PI) * Math.PI;
        p.walkPhase += (k - p.walkPhase) * Math.min(1, dt * 12);
      }

      const knightDown = (tr: Trooper) => {
        const sp = TROOPER_SPEC[tr.kind];
        s.score += sp.score; setScore(s.score);
        sfx?.knightDown(tr.kind, at(tr.x + sp.w / 2));
        for (let i = 0; i < 14; i++) {
          emit({ x: tr.x + sp.w / 2, y: tr.y - sp.h * Math.random(), vx: (Math.random() - 0.5) * 260, vy: -100 - Math.random() * 200,
            life: 0.5 + Math.random() * 0.4, size: 2 + Math.random() * 2, g: 1000, drag: 0.8,
            color: tr.kind === 'horse' ? '#6b4428' : tr.kind === 'sword' ? '#9aa3ad' : '#3f6b35', glow: false });
        }
      };

      // ---- Bolts ----
      for (const b of s.bolts) {
        b.x += b.vx * dt;
        if (b.x > CANVAS_W + 40 || b.x < -40) b.alive = false;
        for (const tr of s.troopers) {
          const sp = TROOPER_SPEC[tr.kind];
          if (!b.alive || tr.hp <= 0 || tr.state === 'drop') continue;
          if (b.x > tr.x && b.x < tr.x + sp.w && b.y > tr.y - sp.h && b.y < tr.y) {
            b.alive = false;
            // the shield takes anything that comes at its face
            if (tr.shield > 0 && Math.sign(b.vx) === -tr.dir) {
              tr.shield -= PLAYER_BOLT_DMG; tr.shieldFlash = 0.15;
              sparks(b.x, b.y, b.vx, '#9fd8ff', 8);
              if (tr.shield > 0) sfx?.ricochet(at(b.x));
              if (tr.shield <= 0) {
                tr.shield = 0;
                sfx?.shatter(at(b.x)); sfx?.heal(at(p.x));
                // shield shattered: Ferdi gets some health back, the knight gets angry
                p.hp = Math.min(PLAYER_MAX_HP, p.hp + SHIELD_BREAK_HEAL);
                p.healFlash = 0.6;
                s.score += 15; setScore(s.score);
                for (let i = 0; i < 22; i++) {
                  emit({ x: tr.x + sp.w / 2 + tr.dir * 18, y: tr.y - sp.h * (0.2 + Math.random() * 0.6),
                    vx: (Math.random() - 0.5) * 320, vy: -80 - Math.random() * 260, life: 0.6 + Math.random() * 0.4,
                    size: 2 + Math.random() * 2.5, g: 1100, drag: 0.6, color: Math.random() < 0.5 ? '#cfe9ff' : '#8fb8d8', glow: Math.random() < 0.3 });
                }
                s.shake = Math.max(s.shake, 0.15);
              }
            } else {
              tr.hp -= PLAYER_BOLT_DMG; tr.hitFlash = 0.2;
              sparks(b.x, b.y, b.vx, '#d4ff7a', 10);
              if (tr.hp > 0) sfx?.tink(at(b.x));
              if (tr.hp <= 0) knightDown(tr);
            }
          }
        }
        // Hit the boss
        if (s.phase === 1 && s.intro <= 0 && b.alive && b.x > vaderHitLeft && b.x < vaderHitRight && b.y > vaderScreenY + 60 && b.y < vaderScreenY + VADER_H - 80) {
          b.alive = false;
          s.vader.hp -= PLAYER_BOLT_DMG;
          s.vader.hitFlash = 0.3;
          sfx?.bonk(at(b.x));
          sparks(b.x, b.y, b.vx, '#ffd27a', 14);
          s.shake = Math.max(s.shake, 0.12);
          s.score += 10;
          setVaderHp(s.vader.hp);
          setScore(s.score);
          if (s.vader.hp <= 0 && s.phase === 1) intoFurnace();
        }
      }
      s.bolts = s.bolts.filter(b => b.alive);

      const v = s.vader;
      if (s.phase === 2) furnaceUpdate(dt, now / 1000);
      else {
      // ---- Boss logic ----
      if (v.hitFlash > 0) v.hitFlash -= dt;
      if (v.recoil > 0) v.recoil = Math.max(0, v.recoil - dt * 2.5);
      // Pace back and forth when not attacking
      if (v.windup <= 0 && v.recoil <= 0 && v.stomp <= 0) {
        v.offset += v.walkDir * 45 * dt;
        v.walkPhase += dt * 6;
        if (v.offset < -90) { v.offset = -90; v.walkDir = 1; }
        if (v.offset > 0) { v.offset = 0; v.walkDir = -1; }
      }
      // ---- Reinforcements ----
      // Every 13 seconds he stomps, the ceiling hatches open and
      // the next wave drops in, whether or not the last one is beaten. A
      // crowded arena holds the drop back until it thins out.
      s.trooperTimer -= dt;
      if (s.trooperTimer <= 0 && s.troopers.length < 4 && v.stomp <= 0 && v.windup <= 0) {
        {
          const w = s.wave < WAVES.length
            ? WAVES[s.wave]
            : (['dagger', 'sword', 'horse'] as TrooperKind[]).sort(() => Math.random() - 0.5).slice(0, 3);
          s.pendingWave = [...w];
          s.wave += 1;
          v.stomp = STOMP_TIME;
          s.trooperTimer = WAVE_EVERY;
        }
      }
      if (v.stomp > 0) {
        const before = v.stomp;
        v.stomp -= dt;
        // the foot comes down two thirds of the way through
        if (before > STOMP_TIME * 0.35 && v.stomp <= STOMP_TIME * 0.35) {
          s.shake = Math.max(s.shake, 0.5);
          sfx?.stomp(at(vaderScreenX + VADER_W * 0.1));
          window.setTimeout(() => sfx?.creak(at(HATCHES[1])), 120);
          dust(vaderScreenX + VADER_W * 0.1, GROUND_Y, 18, 120, 140);
          for (let i = 0; i < 18; i++) {
            const a = -Math.PI * (0.1 + Math.random() * 0.8);
            emit({ x: vaderScreenX + VADER_W * 0.1, y: GROUND_Y - 2, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300,
              life: 0.4 + Math.random() * 0.4, size: 1.5 + Math.random() * 2, g: 1200, drag: 1, color: '#6a4a4a', glow: false });
          }
          // grit shaken loose from the ceiling all along the arena
          for (let i = 0; i < 24; i++) {
            emit({ x: Math.random() * (CANVAS_W - 200), y: CEILING_Y + 2, vx: (Math.random() - 0.5) * 20, vy: 30 + Math.random() * 80,
              life: 0.8 + Math.random() * 0.6, size: 1 + Math.random() * 1.5, g: 600, drag: 0.3, color: '#7a6a70', glow: false });
          }
          // open a hatch for each knight, and drop them through
          const free = HATCHES.map((_, k) => k).sort(() => Math.random() - 0.5);
          s.pendingWave.forEach((kind, n) => {
            const k = free[n % free.length];
            const sp = TROOPER_SPEC[kind];
            s.hatchHold[k] = 1.6;
            window.setTimeout(() => sfx?.fallWhistle(0.55 + n * 0.08, at(HATCHES[k])), 150 + n * 90);
            s.troopers.push({
              kind, x: HATCHES[k] - sp.w / 2, y: CEILING_Y - 10 - n * 30, vy: 0,
              hp: sp.hp, maxHp: sp.hp, shield: sp.shield, state: 'drop', landT: 0,
              shootTimer: 0.6 + Math.random() * 0.6, phase: 0, dir: 1, hitFlash: 0,
              strike: 0, struck: false, shieldFlash: 0, burn: 0,
            });
          });
          s.pendingWave = [];
        }
      }
      for (let k = 0; k < HATCHES.length; k++) {
        if (s.hatchHold[k] > 0) { s.hatchHold[k] -= dt; s.hatchOpen[k] = Math.min(1, s.hatchOpen[k] + dt * 5); }
        else s.hatchOpen[k] = Math.max(0, s.hatchOpen[k] - dt * 2);
      }
      for (const tr of s.troopers) {
        const sp = TROOPER_SPEC[tr.kind];
        if (tr.hitFlash > 0) tr.hitFlash -= dt;
        if (tr.shieldFlash > 0) tr.shieldFlash -= dt;
        if (tr.burn > 0 && tr.hp > 0) {
          const step = Math.min(dt, tr.burn);
          tr.burn -= dt;
          tr.hp -= BURN_DMG / BURN_TIME * step;
          // flames licking up the knight (the rider, on a horse)
          const top = tr.kind === 'horse' ? 0.55 : 0.1;
          if (Math.random() < dt * 30) {
            emit({ x: tr.x + sp.w * (tr.kind === 'horse' ? 0.35 + Math.random() * 0.3 : 0.2 + Math.random() * 0.6),
              y: tr.y - sp.h * (top + Math.random() * 0.45), vx: (Math.random() - 0.5) * 30, vy: -60 - Math.random() * 60,
              life: 0.35 + Math.random() * 0.3, size: 3 + Math.random() * 3, g: -120, drag: 0.5,
              color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', glow: true });
          }
          if (tr.hp <= 0) knightDown(tr);
        }
        if (tr.state === 'drop') {
          // a hatch only opens once the stomp has landed, so they fall through it
          tr.vy += GRAVITY * 0.8 * dt;
          tr.y += tr.vy * dt;
          if (tr.y >= GROUND_Y) {
            tr.y = GROUND_Y; tr.vy = 0; tr.state = 'land'; tr.landT = 0.6;
            sfx?.clank(tr.kind === 'horse', at(tr.x + sp.w / 2));
            if (s.vader.windup <= 0) s.vader.attackTimer = Math.max(s.vader.attackTimer, LANDING_GRACE);
            dust(tr.x + sp.w / 2, GROUND_Y, 10, 50, 80);
            s.shake = Math.max(s.shake, 0.08);
          }
          continue;
        }
        if (tr.state === 'land') {
          tr.landT -= dt;
          tr.dir = p.x + PLAYER_W / 2 >= tr.x + sp.w / 2 ? 1 : -1;
          if (tr.landT <= 0) tr.state = 'active';
          continue;
        }
        const dist = p.x + PLAYER_W / 2 - (tr.x + sp.w / 2);
        if (tr.strike <= 0) tr.dir = dist >= 0 ? 1 : -1;
        const shielded = tr.shield > 0;
        const speed = shielded ? sp.speed : sp.fastSpeed;
        const melee = true;
        const reach = sp.range + (melee ? PLAYER_W / 2 : 0);
        if (Math.abs(dist) > reach && tr.strike <= 0) {
          tr.x += tr.dir * speed * dt;
          const stepBefore = Math.floor(tr.phase / Math.PI);
          tr.phase += dt * (tr.kind === 'horse' ? 12 : speed > 120 ? 16 : speed < 60 ? 5 : 9);
          // clip clop: a hoof every half stride
          if (tr.kind === 'horse' && Math.floor(tr.phase / Math.PI) !== stepBefore) sfx?.hoof(at(tr.x + sp.w / 2));
        } else tr.phase *= 0.9;
        tr.x = Math.max(0, Math.min(CANVAS_W - VADER_W * 0.4 - sp.w, tr.x));
        tr.shootTimer -= dt;
        if (melee) {
          // close-range slash or lance thrust: a short wind-up, then the swing
          if (tr.strike > 0) {
            tr.strike += dt / 0.55;
            if (!tr.struck && tr.strike > 0.6) {
              tr.struck = true;
              // Jack, Dec 22: a daggerman only stabs what is in front of him; get behind him and the blade misses
              const inFront = tr.kind !== 'dagger' || dist * tr.dir > 0;
              if (inFront && Math.abs(dist) < reach + 14 && p.y + PLAYER_H > GROUND_Y - sp.h) {
                if (hurt(sp.damage, 0.9)) {
                  if (tr.kind === 'sword') sfx?.dizzy(at(p.x + PLAYER_W / 2));
                  // the bash breaks your guard: knocked back, gun down for a moment
                  p.vx = tr.dir * (tr.kind === 'dagger' ? 300 : 520); p.vy = tr.kind === 'dagger' ? -160 : -260; p.onGround = false; p.stun = tr.kind === 'sword' ? 0.7 : tr.kind === 'dagger' ? 0.2 : 0.35;
                  sparks(p.x + PLAYER_W / 2, p.y + PLAYER_H * 0.5, -tr.dir, '#9fd8ff', 12);
                  s.shake = Math.max(s.shake, 0.25);
                }
              }
            }
            if (tr.strike >= 1) { tr.strike = 0; tr.struck = false; }
          } else if (Math.abs(dist) <= reach + 6 && tr.shootTimer <= 0) {
            tr.shootTimer = shielded ? sp.fireEvery : sp.fireEvery * 0.7;
            tr.strike = 0.001;
            window.setTimeout(() => sfx?.swing(tr.kind, at(tr.x + sp.w / 2)), 280);
          }
        } else if (Math.abs(dist) <= reach + 4 && tr.shootTimer <= 0) {
          tr.shootTimer = sp.fireEvery * (0.85 + Math.random() * 0.3);
          s.enemyBolts.push({ x: tr.x + (tr.dir > 0 ? sp.w : 0), y: GROUND_Y - sp.h * 0.66, vx: 470 * tr.dir, alive: true, dmg: sp.damage });
        }
      }
      s.troopers = s.troopers.filter(tr => tr.hp > 0);
      for (const eb of s.enemyBolts) {
        eb.x += eb.vx * dt;
        if (eb.x < -40 || eb.x > CANVAS_W + 40) eb.alive = false;
        if (eb.alive && eb.x > p.x && eb.x < p.x + PLAYER_W && eb.y > p.y && eb.y < p.y + PLAYER_H) {
          if (p.invuln <= 0) {
            sparks(eb.x, eb.y, eb.vx, '#d9c08a', 8);
            eb.alive = false;
            hurt(eb.dmg, 0.3);
          }
        }
      }
      s.enemyBolts = s.enemyBolts.filter(eb => eb.alive);
      if (v.windup > 0) {
        v.windup -= dt;
        v.handRaise = Math.min(1, v.handRaise + dt * 2.2);
        // heat gathering: embers drawn in from all round toward the glove
        if (v.handX && Math.random() < 0.9) {
          for (let i = 0; i < 2; i++) {
            const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 90;
            emit({ x: v.handX + Math.cos(a) * r, y: v.handY + Math.sin(a) * r,
              vx: -Math.sin(a) * 60, vy: Math.cos(a) * 60,
              life: 0.45, size: 1.5 + Math.random() * 2, drag: 1.5,
              color: Math.random() < 0.3 ? '#ffe2a0' : '#ff7a1a', glow: true,
              pull: { x: v.handX, y: v.handY, k: 18 } });
          }
        }
        if (v.windup <= 0) {
          // spawn shockwave
          s.shockwaves.push({
            x: vaderScreenX,
            y: GROUND_Y - SHOCKWAVE_H,
            w: 96,
            h: SHOCKWAVE_H,
            hitCooldown: 0,
            age: 0,
            seed: Math.random() * 10,
            burned: [],
          });
          v.attackTimer = ATTACK_INTERVAL;
          v.recoil = 1;
          s.shake = 0.35;
          sfx?.fireWave((vaderScreenX + 40) / SHOCKWAVE_SPEED, vaderScreenX, 0, CANVAS_W);
          // the slam: a ring of grit thrown off the ground where the wave is born
          for (let i = 0; i < 26; i++) {
            const a = -Math.PI * (0.05 + Math.random() * 0.9);
            const sp = 120 + Math.random() * 380;
            emit({ x: vaderScreenX + 20, y: GROUND_Y - 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
              life: 0.4 + Math.random() * 0.5, size: 1.5 + Math.random() * 2.5, g: 1200, drag: 1,
              color: Math.random() < 0.5 ? '#4a3a30' : '#ffa040', glow: Math.random() < 0.4 });
          }
          dust(vaderScreenX + 20, GROUND_Y, 12, 90, 120);
        }
      } else {
        v.handRaise = Math.max(0, v.handRaise - dt * 3);
        if (v.stomp <= 0) v.attackTimer -= dt;
        if (v.attackTimer <= 0 && v.stomp <= 0) { v.windup = WINDUP_TIME; sfx?.windup(WINDUP_TIME, at(vaderScreenX + 40)); }
      }

      // ---- Shockwaves ----
      for (const sw of s.shockwaves) {
        sw.x -= SHOCKWAVE_SPEED * dt;
        sw.age += dt;
        if (sw.hitCooldown > 0) sw.hitCooldown -= dt;
        const grow = easeOut(clamp01(sw.age / 0.35));
        const WH = sw.h * 1.6 * grow;
        // embers thrown up off the flames, drifting back as it rolls on
        for (let i = 0; i < 2; i++) {
          emit({ x: sw.x + Math.random() * WH * 0.8, y: GROUND_Y - WH * (0.3 + Math.random() * 0.6),
            vx: -SHOCKWAVE_SPEED * 0.5 + Math.random() * 120, vy: -60 - Math.random() * 120,
            life: 0.4 + Math.random() * 0.4, size: 1 + Math.random() * 1.8, g: -140, drag: 1.2,
            color: Math.random() < 0.4 ? '#ffe08a' : '#ff7a1a', glow: true });
        }
        // smoke rolling up behind it
        if (Math.random() < 0.5) {
          emit({ x: sw.x + sw.w * (0.5 + Math.random() * 0.8), y: GROUND_Y - WH * 0.6,
            vx: -40 + Math.random() * 30, vy: -40 - Math.random() * 30, life: 0.8 + Math.random() * 0.5,
            size: 6 + Math.random() * 6, g: -30, drag: 1, color: 'rgba(60,50,45,0.35)', glow: false, grow: true });
        }
        // sparks scraped off the floor at the front
        if (Math.random() < 0.8) {
          emit({ x: sw.x - 4, y: GROUND_Y - 1, vx: -SHOCKWAVE_SPEED * (0.6 + Math.random() * 0.6), vy: -40 - Math.random() * 160,
            life: 0.3 + Math.random() * 0.3, size: 1 + Math.random() * 1.6, g: 1100, drag: 0.5,
            color: Math.random() < 0.5 ? '#ffb070' : '#ff6a1a', glow: true });
        }
        // Burn the knights it rolls over, once per wave
        for (const tr of s.troopers) {
          if (tr.hp <= 0 || tr.state === 'drop' || sw.burned.includes(tr)) continue;
          const tw = TROOPER_SPEC[tr.kind].w;
          if (tr.x < sw.x + sw.w && tr.x + tw > sw.x) {
            sw.burned.push(tr);
            tr.burn = BURN_TIME;
            sfx?.burn(at(tr.x + TROOPER_SPEC[tr.kind].w / 2));
            // and the shield is scorched
            if (tr.shield > 0) {
              tr.shield = Math.max(0, tr.shield - WAVE_SHIELD_DMG); tr.shieldFlash = 0.15;
            }
          }
        }
        // Collide with player
        if (
          sw.hitCooldown <= 0 &&
          p.invuln <= 0 &&
          p.x < sw.x + sw.w &&
          p.x + PLAYER_W > sw.x &&
          p.y < sw.y + sw.h &&
          p.y + PLAYER_H > sw.y
        ) {
          sw.hitCooldown = 0.5;
          hurt(SHOCKWAVE_DMG, 1.2);
        }
      }
      s.shockwaves = s.shockwaves.filter(sw => sw.x + sw.w > -40);
      } // end of phase 1

      // ---- Particles ----
      for (const q of s.particles) {
        q.life -= dt;
        if (q.pull) {
          const dx = q.pull.x - q.x, dy = q.pull.y - q.y;
          q.vx += dx * q.pull.k * dt; q.vy += dy * q.pull.k * dt;
          if (dx * dx + dy * dy < 100) q.life = Math.min(q.life, 0.05);
        }
        q.vy += q.g * dt;
        const dr = Math.max(0, 1 - q.drag * dt);
        q.vx *= dr; q.vy *= dr;
        q.x += q.vx * dt; q.y += q.vy * dt;
        // grit bounces once off the floor and skids
        if (q.g > 500 && q.y > GROUND_Y) { q.y = GROUND_Y; q.vy *= -0.3; q.vx *= 0.6; }
      }
      s.particles = s.particles.filter(q => q.life > 0);
      s.shake = Math.max(0, s.shake - dt);

      // ---- Render ----
      ctx.save();
      if (s.shake > 0) {
        const m = s.shake * 22;
        ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
      }
      const t = now / 1000;
      if (s.phase === 2 && s.boiler.dying > 0) {
        const dk = s.boiler.dying;
        const z = dk < DEATH_BIG ? 1 + 0.12 * Math.min(1, dk / DEATH_BIG) ** 1.5 : 1 + 0.12 * Math.max(0, 1 - (dk - DEATH_BIG) * 6) - 0.04 * Math.sin(Math.min(1, (dk - DEATH_BIG) * 2) * Math.PI);
        ctx.translate(640, 300); ctx.scale(z, z); ctx.translate(-640, -300);
      }
      if (s.phase === 2) drawFurnace(t);
      else {
      // Sky/space background
      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bg.addColorStop(0, '#02020a');
      bg.addColorStop(0.7, '#0a0518');
      bg.addColorStop(1, '#1a0410');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Stars
      ctx.fillStyle = '#fff';
      for (const st of s.starField) {
        const a = 0.4 + Math.sin(t * 3 + st.tw) * 0.3;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Distant planet
      ctx.save();
      const pg = ctx.createRadialGradient(140, 100, 5, 140, 100, 55);
      pg.addColorStop(0, '#ff9d5c');
      pg.addColorStop(0.6, '#a83f1f');
      pg.addColorStop(1, 'rgba(80,20,10,0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(140, 100, 55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Ground
      const gg = ctx.createLinearGradient(0, GROUND_Y, 0, CANVAS_H);
      gg.addColorStop(0, '#2a1f24');
      gg.addColorStop(1, '#0a0405');
      ctx.fillStyle = gg;
      ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y);
      // Ground line highlight
      ctx.fillStyle = 'rgba(255, 60, 60, 0.35)';
      ctx.fillRect(0, GROUND_Y - 1, CANVAS_W, 2);

      // Furnace glow on the floor under the Metal Mechanic
      const glowPulse = 1 + Math.sin(t * 3) * 0.15;
      const rg = ctx.createRadialGradient(
        vaderScreenX + VADER_W * 0.3, GROUND_Y, 0,
        vaderScreenX + VADER_W * 0.3, GROUND_Y, VADER_W * 0.7 * glowPulse,
      );
      rg.addColorStop(0, 'rgba(255,110,30,0.4)');
      rg.addColorStop(1, 'rgba(255,110,30,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(vaderScreenX + VADER_W * 0.3, GROUND_Y, VADER_W * 0.7 * glowPulse, 0, Math.PI * 2);
      ctx.fill();

      // The ceiling and its hatches. Reinforcements drop through these.
      {
        const cg = ctx.createLinearGradient(0, 0, 0, CEILING_Y);
        cg.addColorStop(0, '#0d0d12'); cg.addColorStop(1, '#2a2730');
        ctx.fillStyle = cg; ctx.fillRect(0, 0, CANVAS_W, CEILING_Y);
        ctx.fillStyle = 'rgba(255,60,60,0.35)'; ctx.fillRect(0, CEILING_Y - 2, CANVAS_W, 2);
        for (let x = 20; x < CANVAS_W; x += 60) { ctx.fillStyle = '#1a181f'; ctx.fillRect(x, 6, 30, 4); }
        for (let k = 0; k < HATCHES.length; k++) {
          const o = easeInOut(s.hatchOpen[k]);
          const hx = HATCHES[k], hw = 64;
          // light spilling down out of an open hatch
          if (o > 0.02) {
            const lg = ctx.createLinearGradient(0, CEILING_Y, 0, GROUND_Y);
            lg.addColorStop(0, `rgba(255,230,200,${0.28 * o})`); lg.addColorStop(1, 'rgba(255,230,200,0)');
            ctx.fillStyle = lg;
            ctx.beginPath(); ctx.moveTo(hx - hw / 2, CEILING_Y); ctx.lineTo(hx + hw / 2, CEILING_Y);
            ctx.lineTo(hx + hw, GROUND_Y); ctx.lineTo(hx - hw, GROUND_Y); ctx.closePath(); ctx.fill();
            ctx.fillStyle = `rgba(255,240,220,${0.8 * o})`; ctx.fillRect(hx - hw / 2, CEILING_Y - 8, hw, 8);
          }
          // two doors that swing down and apart
          ctx.fillStyle = '#3b3742'; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5;
          for (const sgn of [-1, 1]) {
            ctx.save();
            ctx.translate(hx + sgn * hw / 2, CEILING_Y - 2);
            ctx.rotate(-sgn * o * 1.35);
            ctx.beginPath(); ctx.rect(sgn > 0 ? -hw / 2 : 0, 0, hw / 2, 6); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ff4040'; ctx.fillRect(sgn > 0 ? -6 : 2, 2, 4, 2); ctx.fillStyle = '#3b3742';
            ctx.restore();
          }
        }
      }

      // The Metal Mechanic, drawn in parts: legs, pelvis, chest, head and two arms.
      {
        ctx.save();
        if (v.hitFlash > 0) ctx.globalAlpha = 0.5 + Math.sin(t * 30) * 0.5;
        const walking = v.windup <= 0 && v.recoil <= 0 && v.stomp <= 0;
        const st = v.stomp > 0 ? 1 - v.stomp / STOMP_TIME : -1;
        const ph = v.walkPhase;
        // legs: standing with the front foot forward, a stride when walking
        let tF = 0.1, kF = -0.06, tB = -0.14, kB = -0.1, toeF = 0;
        if (walking) {
          tF = 0.08 + Math.sin(ph) * 0.3; kF = -0.06 - Math.max(0, Math.cos(ph)) * 0.65;
          tB = -0.12 - Math.sin(ph) * 0.3; kB = -0.08 - Math.max(0, -Math.cos(ph)) * 0.65;
        }
        // the stomp: knee up high, hold, slam the boot down, sink into it
        let dip = 0, lift = 0;
        if (st >= 0) {
          lift = st < 0.45 ? easeOut(st / 0.45) : st < 0.55 ? 1 : st < 0.65 ? 1 - Math.pow((st - 0.55) / 0.1, 2) : 0;
          tF = 0.1 + lift * 1.0; kF = -0.06 - lift * 1.35; toeF = lift * 0.25;
          tB = -0.14 - lift * 0.06; kB = -0.1 - lift * 0.12;
          dip = st >= 0.65 ? Math.sin(((st - 0.65) / 0.35) * Math.PI) * 16 : 0;
        }
        // the lower foot stands on the floor; the body rides on top of it
        const hip = Math.max(legDrop(tF, kF), legDrop(tB, kB)) - dip;
        const lunge = v.recoil > 0 ? (v.recoil > 0.8 ? 1 : v.recoil / 0.8) : 0;
        const lean = v.handRaise * 0.07 - lunge * 0.13 + lift * 0.05 + Math.sin(t * 1.3) * 0.012 + (walking ? Math.sin(ph * 2) * 0.015 : 0);
        const fury = clamp01(v.handRaise + lunge);
        const shake = v.windup > 0 ? (Math.random() - 0.5) * 4 * v.handRaise : 0;
        ctx.shadowColor = `rgba(255,110,30,${0.35 + fury * 0.5})`;
        ctx.shadowBlur = 14 + fury * 16;
        // he stands just inside the right edge, drawn at BOSS_SCALE so his head clears the ceiling
        ctx.translate(vaderScreenX + VADER_W * 0.26 + shake - lunge * 16, GROUND_Y + 6);
        ctx.scale(BOSS_SCALE, BOSS_SCALE);
        // contact shadow
        ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(0, 0, 120, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.shadowBlur = 0;
        drawMetalMan(ctx, {
          t, tF, kF, tB, kB, toeF, hip, lean,
          nod: v.handRaise * 0.1 - lunge * 0.1 + (walking ? Math.sin(ph * 2) * 0.03 : 0) + (st > 0.62 && st < 0.8 ? -0.12 : 0),
          swing: walking ? Math.sin(ph) : 0, fury, breathe: Math.sin(t * 2.2),
        });
        // Attack arm, solved each frame from where the hand should be: hanging
        // and swinging with his stride, reaching out and closing round a
        // fireball, then driven down into the floor to send the wave.
        const L1 = VADER_H * 0.17, L2 = VADER_H * 0.16, reach = L1 + L2;
        const swing = walking ? -Math.sin(v.walkPhase) : 0;
        const rest = { x: -14 + swing * 16, y: reach * 0.9 };
        const grip = { x: -reach * 0.86, y: -reach * 0.28 };
        const slam = { x: -reach * 0.8, y: reach * 0.62 };
        let hx: number, hy: number, curl: number;
        if (v.recoil > 0) {
          const k = v.recoil > 0.8 ? easeOut((1 - v.recoil) / 0.2) : 1;
          const back = v.recoil > 0.8 ? 0 : easeInOut(1 - v.recoil / 0.8);
          const sx2 = grip.x + (slam.x - grip.x) * k, sy2 = grip.y + (slam.y - grip.y) * k;
          hx = sx2 + (rest.x - sx2) * back; hy = sy2 + (rest.y - sy2) * back;
          // the fist stays clenched through the slam and the recovery
          curl = 0.85 + 0.15 * (1 - back);
        } else {
          const r = easeInOut(v.handRaise);
          hx = rest.x + (grip.x - rest.x) * r;
          hy = rest.y + (grip.y - rest.y) * r;
          // a clenched fist at rest, squeezing tighter round the fire as it charges
          curl = 0.8 + clamp01((v.handRaise - 0.2) / 0.8) * 0.2;
        }
        const tremor = v.windup > 0 ? v.handRaise : 0;
        hx += Math.sin(t * 38) * tremor * 2;
        hy += Math.cos(t * 33) * tremor * 2;
        const arm = drawMechArm(ctx, hx, hy, L1, L2, curl, tremor, t);
        // the shoulder plate goes on last, so the arm comes out of it
        drawPauldron(ctx);
        // the palm's on-screen position, for the embers and the fireball
        ctx.translate(hx, hy);
        ctx.rotate(arm.fore);
        ctx.translate(18, 0);
        const m = ctx.getTransform();
        v.handX = m.e; v.handY = m.f;
        ctx.restore();
        if (v.handRaise > 0.02 || v.recoil > 0.8) drawFireOrb(ctx, v.handX, v.handY, v.recoil > 0.8 ? 1 : v.handRaise, t);
      }


      // Hand raise orb + telegraph line
      if (v.handRaise > 0.02) {
        ctx.save();
        ctx.globalAlpha = 0.3 + Math.sin(t * 18) * 0.2;
        ctx.fillStyle = '#ff7a1a';
        ctx.fillRect(0, GROUND_Y - 4, CANVAS_W, 4);
        ctx.restore();
      }

      // Waves of fire. The hitbox is still the plain sw.x..sw.x+w box.
      for (const sw of s.shockwaves) {
        const grow = easeOut(clamp01(sw.age / 0.35));
        drawFireWave(ctx, sw.x, GROUND_Y, sw.w, sw.h * 1.6 * grow, t, sw.seed);
      }

      // Knights: a bowman, a knight with sword and shield, and one on horseback
      for (const tr of s.troopers) {
        const sp = TROOPER_SPEC[tr.kind];
        ctx.save();
        const running = (tr.kind === 'sword' && tr.shield <= 0) || (tr.kind === 'horse' && tr.state === 'active' && tr.phase > 0.01 && tr.strike <= 0);
        const bob = tr.state === 'active' && tr.kind !== 'horse' ? -Math.abs(Math.sin(tr.phase)) * (running ? 5 : 3) : 0;
        const crouch = tr.state === 'land' ? easeOut(clamp01(tr.landT / 0.6)) : 0;
        const falling = tr.state === 'drop';
        if (tr.hitFlash > 0) ctx.globalAlpha = 0.55;
        const air = clamp01((GROUND_Y - tr.y) / 400);
        ctx.fillStyle = `rgba(0,0,0,${0.4 * (1 - air)})`;
        ctx.beginPath(); ctx.ellipse(tr.x + sp.w / 2, GROUND_Y + 2, sp.w * 0.45 * (1 - air * 0.6), 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.translate(tr.x + sp.w / 2, tr.y + bob);
        ctx.scale(tr.dir * (1 + crouch * 0.12), 1 - crouch * 0.22);
        const pose = {
          kind: tr.kind, t, phase: tr.phase, running, falling, crouch, strike: tr.strike,
          draw: 0,
          shield: tr.shield, shieldMax: sp.shield, shieldFlash: tr.shieldFlash,
        };
        if (tr.kind === 'horse') drawHorseKnight(ctx, pose);
        else { const k = sp.h / 74; ctx.scale(k, k); drawFootKnight(ctx, pose); }
        ctx.restore();
        // health (and shield) over their heads once they are on the ground
        if (!falling) {
          const bw = 40, bx = tr.x + sp.w / 2 - bw / 2, byy = tr.y - sp.h - 18;
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx - 1, byy - 1, bw + 2, 6);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(bx, byy, bw * Math.max(0, tr.hp) / tr.maxHp, 4);
          if (sp.shield > 0 && tr.shield > 0) {
            ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx - 1, byy - 7, bw + 2, 5);
            ctx.fillStyle = '#8fd0ff'; ctx.fillRect(bx, byy - 6, bw * tr.shield / sp.shield, 3);
          }
        }
      }
      for (const eb of s.enemyBolts) drawArrow(ctx, eb.x, eb.y, Math.sign(eb.vx));
      } // end of phase 1 scenery

      // Player: one still sprite, animated by how it is held. Feet stay on
      // the ground; the body bobs twice a stride, leans into the run, squashes
      // on landing, stretches in the air, and kicks back when it fires.
      if (s.playerImg) {
        ctx.save();
        if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0) ctx.globalAlpha = 0.4;
        const moving = p.onGround && Math.abs(p.vx) > 30;
        const stride = Math.sin(p.walkPhase);
        const bob = moving ? Math.abs(stride) * 5 : 0;
        const breathe = !moving && p.onGround ? Math.sin(t * 3) * 0.02 : 0;
        let sx4 = 1 + breathe * 0.5, sy4 = 1 + breathe;
        if (!p.onGround) {
          const st = clamp01(Math.abs(p.vy) / 900) * 0.12;
          sx4 -= st * 0.6; sy4 += st;
        }
        const sq = easeOut(p.land) * 0.22;
        sx4 += sq; sy4 -= sq;
        if (moving) { sy4 += Math.abs(stride) * 0.04 - 0.02; }
        const lean = (p.vx / MOVE_SPEED) * 0.12 + (moving ? stride * 0.06 : 0) + (!p.onGround ? p.vy / 9000 * p.dir : 0);
        const kickX = -p.dir * easeOut(p.kick) * 6;
        const kickA = -p.dir * easeOut(p.kick) * 0.08;
        // contact shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        const air = clamp01((GROUND_Y - (p.y + PLAYER_H)) / 200);
        ctx.beginPath();
        ctx.ellipse(p.x + PLAYER_W / 2, GROUND_Y + 2, PLAYER_W * 0.42 * (1 - air * 0.5), 5 * (1 - air * 0.5), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(p.x + PLAYER_W / 2 + kickX, p.y + PLAYER_H - bob);
        ctx.rotate(lean + kickA);
        ctx.scale(p.dir * sx4, sy4);
        ctx.drawImage(s.playerImg, -PLAYER_W / 2, -PLAYER_H, PLAYER_W, PLAYER_H);
        ctx.restore();
      }

      if (s.phase === 2) drawFurnaceHazards(t);

      // The throw into the furnace: a white-hot flash fading to the fire.
      if (s.intro > 0) {
        const k = s.intro / FURNACE_INTRO;
        ctx.save();
        ctx.fillStyle = `rgba(255,${Math.round(200 * k)},${Math.round(120 * k)},${Math.min(1, k * 1.4)})`;
        ctx.fillRect(-20, -20, CANVAS_W + 40, CANVAS_H + 40);
        ctx.globalAlpha = Math.min(1, k * 2);
        ctx.fillStyle = '#2a0a00';
        ctx.font = 'bold 44px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('INTO THE FURNACE!', CANVAS_W / 2, CANVAS_H / 2 - 10);
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText('Level 2: shoot the firebox door', CANVAS_W / 2, CANVAS_H / 2 + 24);
        ctx.textAlign = 'left';
        ctx.restore();
      }

      // Muzzle flash: a star of light at the barrel for a few frames
      if (p.muzzle > 0) {
        const mx = p.dir > 0 ? p.x + PLAYER_W + 4 : p.x - 4;
        const my = p.y + PLAYER_H * 0.42;
        const k = p.muzzle / 0.07;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 26 * k + 6);
        mg.addColorStop(0, 'rgba(255,255,240,1)');
        mg.addColorStop(0.3, 'rgba(190,255,120,0.8)');
        mg.addColorStop(1, 'rgba(120,255,60,0)');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(mx, my, 26 * k + 6, 0, Math.PI * 2); ctx.fill();
        ctx.translate(mx, my);
        ctx.rotate(t * 40);
        ctx.fillStyle = 'rgba(240,255,200,0.9)';
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -2); ctx.lineTo(18 * k + 4, 0); ctx.lineTo(0, 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Bolts (green blaster)
      // a long glowing bolt with a hot white core and a tail that fades
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const b of s.bolts) {
        const dir = Math.sign(b.vx);
        const tail = b.x - dir * 46;
        const grad = ctx.createLinearGradient(tail, 0, b.x, 0);
        grad.addColorStop(0, 'rgba(120,255,60,0)');
        grad.addColorStop(1, 'rgba(140,255,80,0.55)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(tail, b.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(210,255,140,0.9)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(b.x - dir * 26, b.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(b.x - dir * 20, b.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();

      // particles last, over everything in the scene
      for (const q of s.particles) {
        const k = q.life / q.max;
        const r = q.grow ? q.size * (1 + (1 - k) * 2.2) : q.size * (0.4 + k * 0.6);
        ctx.globalAlpha = q.grow ? k * 0.9 : Math.min(1, k * 1.6);
        ctx.globalCompositeOperation = q.glow ? 'lighter' : 'source-over';
        ctx.fillStyle = q.color;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore(); // end of screen shake

      // HUD: Ferdi's health + score. Sits right of the global home button.
      {
        const hx = 96, hy = 20, hw = 200, hh = 12;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(hx - 4, hy - 4, hw + 8, hh + 8);
        ctx.fillStyle = '#1a2a10'; ctx.fillRect(hx, hy, hw, hh);
        const k = p.hp / PLAYER_MAX_HP;
        ctx.fillStyle = p.healFlash > 0 ? '#d9ffb0' : k > 0.5 ? '#7ddc3a' : k > 0.25 ? '#facc15' : '#ef4444';
        ctx.fillRect(hx, hy, hw * k, hh);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(hx, hy, hw, hh);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(`${selectedCharacter.name.toUpperCase()}  ${Math.ceil(p.hp)} HP`, hx, hy - 6);
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(`SCORE ${s.score}`, hx, hy + hh + 20);
        if (p.stun > 0) { ctx.fillStyle = '#9fd8ff'; ctx.fillText('GUARD BROKEN', hx + 110, hy + hh + 20); }
        if (p.healFlash > 0) { ctx.fillStyle = '#b6ff7a'; ctx.fillText(`+${SHIELD_BREAK_HEAL} HP`, hx + 110, hy + hh + 20); }
      }

      // Boss HP bar top-right
      const hbW = 260, hbH = 12, hbX = CANVAS_W - hbW - 20, hbY = 20;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(hbX - 4, hbY - 4, hbW + 8, hbH + 8);
      ctx.fillStyle = '#330000';
      ctx.fillRect(hbX, hbY, hbW, hbH);
      ctx.fillStyle = '#ef4444';
      const bossK = s.phase === 2 ? Math.max(0, s.boiler.hp) / BOILER_MAX_HP : Math.max(0, s.vader.hp) / VADER_MAX_HP;
      ctx.fillRect(hbX, hbY, hbW * bossK, hbH);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hbX, hbY, hbW, hbH);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(s.phase === 2 ? `LEVEL 2  THE MECHANIC'S FURNACE  ${Math.max(0, Math.ceil(s.boiler.hp))} HP` : `LEVEL 1  THE METAL MECHANIC  ${Math.max(0, Math.ceil(s.vader.hp))} HP`, hbX + hbW, hbY - 6);
      ctx.textAlign = 'left';

      s.rafId = requestAnimationFrame(step);
    };

    s.rafId = requestAnimationFrame(step);
    // For scripts: read the fight, and call a given wave in now.
    (window as unknown as { __metalDuel?: unknown }).__metalDuel = {
      state: () => ({
        phase: s.phase,
        hp: s.player.hp, stun: s.player.stun, wave: s.wave, vaderHp: s.vader.hp, stomp: s.vader.stomp,
        hatches: [...s.hatchOpen],
        troopers: s.troopers.map(tr => ({ kind: tr.kind, state: tr.state, hp: Math.round(tr.hp), shield: tr.shield, burn: +tr.burn.toFixed(1), x: Math.round(tr.x), y: Math.round(tr.y) })),
      }),
      wave: (n: number) => { s.wave = n; s.troopers = []; s.trooperTimer = 0; },
      phase2: () => intoFurnace(),
      furnace: () => ({ phase: s.phase, intro: s.intro, boilerHp: s.boiler.hp, standing: s.standing ? s.platforms.indexOf(s.standing) : -1, onCoal: s.coals.some(c => c.pad === s.standing),
        smokes: s.smokes.length, coals: s.coals.map(c => ({ x: Math.round(c.x), y: Math.round(c.y), landed: c.landed })), shards: s.shards.length,
        player: { x: Math.round(s.player.x), y: Math.round(s.player.y), hp: s.player.hp } }),
      shootDoor: (n = 1) => { for (let i = 0; i < n; i++) hitBoiler(); },
      heal: () => { s.player.hp = PLAYER_MAX_HP; },
      place: (x: number, y?: number) => { s.player.x = x; if (y !== undefined) { s.player.y = y; s.player.vy = 0; s.standing = null; s.player.onGround = false; } },
    };
    // Ask Vibey's "you are here": which half of the fight, read when asked.
    const offSpot = provideSpot('vibequest-fight', () => {
      if (s.victory) return 'just won: the Metal Mechanic is scrap (victory screen)';
      if (s.player.hp <= 0) return 'just lost (game over screen)';
      if (s.phase === 2) return `phase 2, inside the Mechanic's furnace (furnace ${Math.max(0, Math.ceil(s.boiler.hp))} HP, player ${s.player.hp} HP)`;
      return `phase 1, the arena vs the Metal Mechanic (boss ${Math.max(0, Math.ceil(s.vader.hp))} HP, wave ${s.wave}, player ${s.player.hp} HP)`;
    });
    return () => {
      offSpot();
      s.running = false;
      cancelAnimationFrame(s.rafId);
      delete (window as unknown as { __metalDuel?: unknown }).__metalDuel;
      releaseGoofy();
    };
  }, [isStarted]);

  const handleStart = () => {
    resetGame();
    setIsStarted(true);
  };
  const handleRestart = () => {
    resetGame();
    setIsStarted(false);
    setTimeout(() => setIsStarted(true), 30);
  };
  const handleBack = () => {
    stateRef.current.running = false;
    onBack();
  };

  const showMenu = !isStarted || isGameOver || isVictory;

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="border-2 sm:border-4 border-red-700 rounded-lg touch-none"
        style={{
          width: '100%',
          height: 'auto',
          maxWidth: `min(100vw, calc((100vh - 180px) * ${CANVAS_W} / ${CANVAS_H}))`,
          maxHeight: 'calc(100vh - 180px)',
        }}
      />

      {isTouch && !showMenu && <TouchGamepad onChange={handleTouch} />}

      {showMenu && (
        <div className="absolute inset-0 flex items-center justify-center overflow-y-auto p-4 bg-gradient-to-br from-slate-950 via-black to-red-950/60">
          <div className="bg-black/80 backdrop-blur-xl rounded-3xl p-5 sm:p-8 text-center space-y-4 sm:space-y-6 max-w-lg w-full my-auto border border-red-900/60">
            {isVictory && (
              <>
                <h1 className="text-4xl sm:text-5xl font-bold text-yellow-300">⚔️ VICTORY ⚔️</h1>
                <p className="text-xl sm:text-2xl text-white">The Metal Mechanic is scrap!</p>
                <p className="text-lg text-white/80">Score: {score}</p>
              </>
            )}
            {isGameOver && !isVictory && (
              <>
                <h1 className="text-4xl sm:text-5xl font-bold text-red-500">GAME OVER</h1>
                <p className="text-xl sm:text-2xl text-white">The Metal Mechanic wins this one…</p>
                <p className="text-lg text-white/80">Score: {score}</p>
              </>
            )}
            {!isGameOver && !isVictory && (
              <>
                <h1 className="text-4xl sm:text-5xl font-bold text-white tracking-wide">METAL MECHANICS</h1>
                <p className="text-base sm:text-lg text-white/80">Blast the Metal Mechanic (5 damage a shot). Jump his wave of fire. Every 13 seconds he stomps and knights drop from the ceiling, and his fire burns them too. Beat him and he throws you into his furnace for round two.</p>
                <div className="text-left text-white/60 text-xs space-y-0.5">
                  <p>🗡️ Daggerman: 15 HP (three shots), walks right up to you and stabs for 10, but only from the front</p>
                  <p>🛡️ Sword and Shield Knight: 75 HP behind a shield. Shoot the shield from the front to break it and win back 25 HP, then watch out, he charges</p>
                  <p>🐎 Horse Knight: 150 HP, rides you down with a lance</p>
                  <p>🔥 Level 2, the Furnace: the floor is fire, so stay on the bolted platforms. Coal drops into the gaps and bursts into eight flaming pieces. Jump his smoke, which rolls straight across the room, and shoot the firebox door (Down drops through a platform)</p>
                </div>
                {isTouch ? (
                  <div className="text-left text-white/70 text-sm space-y-1">
                    <p>◀ ▶ D-pad to move</p>
                    <p>🟢 JUMP to leap over the fire</p>
                    <p>💥 Red button to fire blaster</p>
                  </div>
                ) : (
                  <div className="text-left text-white/70 text-sm space-y-1">
                    <p>🎮 Arrow keys / A D to move</p>
                    <p>⬆️ Space / W / Up to jump the fire</p>
                    <p>💥 X / Z / Ctrl to fire blaster</p>
                  </div>
                )}
              </>
            )}
            <div className="flex gap-4 justify-center flex-wrap">
              <button
                onClick={isGameOver || isVictory ? handleRestart : handleStart}
                disabled={!isReady}
                className="px-6 sm:px-8 py-3 sm:py-4 bg-red-700 hover:bg-red-600 disabled:bg-gray-600 text-white font-bold rounded-xl text-lg sm:text-xl transition-colors"
              >
                {!isReady ? 'Loading…' : isGameOver || isVictory ? 'Try Again' : 'START'}
              </button>
              <button
                onClick={handleBack}
                className="px-6 sm:px-8 py-3 sm:py-4 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl text-lg sm:text-xl transition-colors"
              >
                Back
              </button>
            </div>
          </div>
        </div>
      )}

      {!showMenu && (
        <div className="absolute top-2 right-2 sm:top-4 sm:right-4 flex gap-1.5 sm:gap-2 z-40">
          {onChangeCharacter && (
            <button onClick={() => { stateRef.current.running = false; onChangeCharacter(); }}
              className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Change Character">🎮</button>
          )}
          {onChangeMode && (
            <button onClick={() => { stateRef.current.running = false; onChangeMode(); }}
              className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Change Mode">🎯</button>
          )}
          <button onClick={handleRestart} className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Restart">🔄</button>
          <button onClick={handleBack} className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Back">🏠</button>
        </div>
      )}
    </div>
  );
};
