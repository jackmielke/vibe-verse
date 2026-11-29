// Multiplayer Boss Rush Engine - Co-op boss fight with Sloopy the slimeball (drawn in sloopyDraw.ts)
import { drawSloopy, drawSlimeBomb, drawPuddle, drawGooOnFeet, drawSlimeWheel, drawSquishSplat } from './sloopyDraw';

/** The little slimeball he leaves behind in phase 3. It only hops and rolls. */
interface LittleSlime {
  x: number; y: number; width: number; height: number;
  vx: number; vy: number; hp: number; maxHp: number;
  mode: 'hop' | 'roll'; t: number; spin: number; flash: number; onGround: boolean;
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface DifficultySettings {
  bossMaxHealth: number;
  bossJumpForce: number;
  bossJumpCooldownBase: number;
  bossPunchCooldownBase: number;
  bossDamageMultiplier: number;
  bossSpeedMultiplier: number;
  playerLives: number;
  playerDamage: number;
  scoreMultiplier: number;
}

const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultySettings> = {
  easy: {
    bossMaxHealth: 200,
    bossJumpForce: -700,
    bossJumpCooldownBase: 2.5,
    bossPunchCooldownBase: 4,
    bossDamageMultiplier: 0.7,
    bossSpeedMultiplier: 0.7,
    playerLives: 5,
    playerDamage: 8,
    scoreMultiplier: 0.5,
  },
  medium: {
    bossMaxHealth: 300,
    bossJumpForce: -900,
    bossJumpCooldownBase: 2,
    bossPunchCooldownBase: 3,
    bossDamageMultiplier: 1,
    bossSpeedMultiplier: 1,
    playerLives: 3,
    playerDamage: 5,
    scoreMultiplier: 1,
  },
  hard: {
    bossMaxHealth: 450,
    bossJumpForce: -1100,
    bossJumpCooldownBase: 1.2,
    bossPunchCooldownBase: 1.8,
    bossDamageMultiplier: 1.5,
    bossSpeedMultiplier: 1.4,
    playerLives: 2,
    playerDamage: 3,
    scoreMultiplier: 2,
  },
};

export interface MultiplayerBossRushConfig {
  onScoreUpdate: (score: number) => void;
  onPlayerHit: (player: 1 | 2, livesRemaining: number) => void;
  onGameOver: () => void;
  onVictory: () => void;
  onBossHealthUpdate: (health: number, maxHealth: number) => void;
  onSfx?: (sfxName: 'punchWindup' | 'punchHit' | 'squashLand' | 'playerHit') => void;
  difficulty?: Difficulty;
}

interface Projectile {
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  velocityY: number;
  isPlayerProjectile: boolean;
  playerId?: 1 | 2;
  active: boolean;
}

interface MiniGoopy {
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  velocityY: number;
  active: boolean;
  fuseTimer: number;
  isExploding: boolean;
  explosionTimer: number;
}

interface Player {
  id: 1 | 2;
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  velocityY: number;
  isJumping: boolean;
  isDucking: boolean;
  direction: 'left' | 'right';
  shootCooldown: number;
  isInvulnerable: boolean;
  invulnerabilityTimer: number;
  lives: number;
  isDead: boolean;
  /** Seconds left stuck in a slime puddle: no walking, no jumping, still shooting. */
  stuck: number;
  /** After pulling free, a moment before a puddle can grab you again. */
  stuckImmune: number;
  /** Seconds left squashed flat after Sloopy landed on you. */
  squashed: number;
}

interface FistPunch {
  active: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  direction: 'left' | 'right';
  timer: number;
  windupTimer: number;
  isWindingUp: boolean;
}

interface GoopyBoss {
  x: number;
  y: number;
  width: number;
  height: number;
  baseWidth: number;
  baseHeight: number;
  health: number;
  maxHealth: number;
  velocityX: number;
  velocityY: number;
  isJumping: boolean;
  isSquashing: boolean;
  squashTimer: number;
  targetX: number;
  jumpCooldown: number;
  hitFlash: number;
  phase: number;
  scaleX: number;
  scaleY: number;
  fistPunch: FistPunch;
  /**
   * The Rolling Charge (Jack, Nov 29 2026), his phase 1 attack in place of a
   * punch: he curls into a wheel, rolls across the floor and uncurls. The
   * wheel is short enough to jump over (see WHEEL_D).
   */
  roll: { state: 'none' | 'curl' | 'roll' | 'uncurl'; t: number; dir: number; x: number; spin: number };
  /**
   * Phase 3 (Jack, Nov 29 2026): he spits out a little slimeball, jumps up
   * through the ceiling, and you have AWAY_TIME to beat the little one.
   * spit: spitting it out; leap: going up; away: off screen; warn: his shadow
   * shows where he lands; then he drops (normal landing, can squash you).
   * dizzy: you beat the little one in time, so he lands dazed.
   */
  away: { state: 'none' | 'spit' | 'leap' | 'away' | 'warn'; t: number; won: boolean; targetX: number };
  dizzy: number;
  punchCooldown: number;
  isTransforming: boolean;
  transformTimer: number;
  transformScale: number;
  enraged: boolean;
  // Death animation state
  isDying: boolean;
  deathTimer: number;
  deathRotation: number;
  deathScale: number;
}

interface Particle {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  isStar?: boolean;
  rotation?: number;
  rotationSpeed?: number;
}

interface KnockoutState {
  active: boolean;
  timer: number;
  phase: 'slowmo' | 'slam' | 'hold' | 'done';
  textScale: number;
  textY: number;
  shakeIntensity: number;
  particles: Particle[];
}

export class MultiplayerBossRushEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: MultiplayerBossRushConfig;
  private difficulty: Difficulty;
  private difficultySettings: DifficultySettings;
  private animationId: number | null = null;
  private keys: { [key: string]: boolean } = {};
  private images: { [key: string]: HTMLImageElement } = {};
  private audioContext: AudioContext | null = null;
  /** Aborted on dispose(): removes every window listener this engine added. */
  private teardown = new AbortController();
  private lastTime = 0;

  // Game state
  private player1: Player;
  private player2: Player;
  private boss: GoopyBoss;
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private miniGoopies: MiniGoopy[] = [];
  private score = 0;
  private gameStarted = false;
  /** Sticky slime left where a slime bomb popped (phase 2+). */
  private puddles: { x: number; w: number; life: number; max: number }[] = [];
  private littles: LittleSlime[] = [];
  private knockout: KnockoutState = {
    active: false,
    timer: 0,
    phase: 'slowmo',
    textScale: 0,
    textY: -200,
    shakeIntensity: 0,
    particles: [],
  };

  // Constants
  private readonly GRAVITY = 1500;
  private readonly JUMP_FORCE = -700;
  private readonly MOVE_SPEED = 350;
  private readonly SHOOT_COOLDOWN = 0.18;
  private readonly PROJECTILE_SPEED = 550;
  /** How long a slime puddle holds you, and how long a puddle lasts. */
  private readonly STUCK_TIME = 1.5;
  private readonly PUDDLE_LIFE = 6;
  private readonly PUDDLE_W = 130;
  /** Flat as a pancake after he lands on you. */
  private readonly SQUASH_TIME = 1.0;
  /**
   * The wheel. A jump peaks at 700^2 / (2 * 1500) = 163 px and keeps your feet
   * above 70 px for 0.7 s; at 430 px/s the wheel plus you (120 px) pass in
   * 0.28 s, so a jump timed anywhere in the middle of that clears it. The
   * enraged wheel (90 px, 520 px/s) leaves a 0.6 s window for 0.27 s.
   */
  private readonly WHEEL_D = 70;
  private readonly WHEEL_D_ENRAGED = 90;
  private readonly WHEEL_SPEED = 430;
  private readonly WHEEL_SPEED_ENRAGED = 520;
  private readonly CURL_TIME = 0.7;
  /** Phase 3: seconds you get to beat the little slimeball, and its health in hits. */
  private readonly AWAY_TIME = 10;
  private readonly LITTLE_HITS = 12;
  private readonly WARN_TIME = 1.1;
  private readonly DIZZY_TIME = 2.5;
  private readonly UNCURL_TIME = 0.35;
  private readonly GROUND_Y = 450;

  constructor(canvas: HTMLCanvasElement, config: MultiplayerBossRushConfig) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.config = config;
    this.difficulty = config.difficulty || 'medium';
    this.difficultySettings = DIFFICULTY_SETTINGS[this.difficulty];

    this.player1 = this.createPlayer(1, 100);
    this.player2 = this.createPlayer(2, 200);
    this.boss = this.createBoss();
    this.setupEventListeners();
    this.initAudio();
  }

  setDifficulty(difficulty: Difficulty) {
    this.difficulty = difficulty;
    this.difficultySettings = DIFFICULTY_SETTINGS[difficulty];
  }

  private createPlayer(id: 1 | 2, startX: number): Player {
    return {
      id,
      x: startX,
      y: this.GROUND_Y - 60,
      width: 50,
      height: 60,
      velocityX: 0,
      velocityY: 0,
      isJumping: false,
      isDucking: false,
      direction: 'right',
      shootCooldown: 0,
      isInvulnerable: false,
      invulnerabilityTimer: 0,
      lives: this.difficultySettings.playerLives,
      isDead: false,
      stuck: 0,
      stuckImmune: 0,
      squashed: 0,
    };
  }

  private createBoss(): GoopyBoss {
    const width = 120;
    const height = 120;
    return {
      x: this.canvas.width / 2 - width / 2,
      y: this.GROUND_Y - height,
      width,
      height,
      baseWidth: width,
      baseHeight: height,
      health: this.difficultySettings.bossMaxHealth,
      maxHealth: this.difficultySettings.bossMaxHealth,
      velocityX: 0,
      velocityY: 0,
      isJumping: false,
      isSquashing: false,
      squashTimer: 0,
      targetX: this.canvas.width / 2,
      jumpCooldown: this.difficultySettings.bossJumpCooldownBase,
      hitFlash: 0,
      phase: 1,
      scaleX: 1,
      scaleY: 1,
      fistPunch: {
        active: false,
        x: 0,
        y: 0,
        width: 80,
        height: 40,
        direction: 'left',
        timer: 0,
        windupTimer: 0,
        isWindingUp: false,
      },
      roll: { state: 'none', t: 0, dir: 1, x: 0, spin: 0 },
      away: { state: 'none', t: 0, won: false, targetX: 0 },
      dizzy: 0,
      punchCooldown: this.difficultySettings.bossPunchCooldownBase,
      isTransforming: false,
      transformTimer: 0,
      transformScale: 1,
      enraged: false,
      isDying: false,
      deathTimer: 0,
      deathRotation: 0,
      deathScale: 1,
    };
  }

  private initAudio() {
    try {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch (e) {
      console.warn('Web Audio API not supported');
    }
  }

  private playSound(freq: number, duration: number, type: OscillatorType = 'square') {
    if (!this.audioContext) return;
    const osc = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    osc.connect(gain);
    gain.connect(this.audioContext.destination);
    osc.frequency.setValueAtTime(freq, this.audioContext.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq / 2, this.audioContext.currentTime + duration);
    osc.type = type;
    gain.gain.setValueAtTime(0.1, this.audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioContext.currentTime + duration);
    osc.start();
    osc.stop(this.audioContext.currentTime + duration);
  }

  private playBounceSound() {
    this.playSound(150, 0.2, 'sine');
  }

  private setupEventListeners() {
    const handleKeyDown = (e: KeyboardEvent) => {
      this.keys[e.code] = true;
      if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
        e.preventDefault();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
    };

    window.addEventListener('keydown', handleKeyDown, { signal: this.teardown.signal });
    window.addEventListener('keyup', handleKeyUp, { signal: this.teardown.signal });
  }

  async loadImage(src: string, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.images[key] = img;
        resolve();
      };
      img.onerror = reject;
      img.src = src;
    });
  }

  async init() {
    this.player1 = this.createPlayer(1, 100);
    this.player2 = this.createPlayer(2, 200);
    this.boss = this.createBoss();
    this.score = 0;
    this.projectiles = [];
    this.particles = [];
    this.miniGoopies = [];
    this.puddles = [];
    this.littles = [];
    this.gameStarted = false;
    this.knockout = {
      active: false,
      timer: 0,
      phase: 'slowmo',
      textScale: 0,
      textY: -200,
      shakeIntensity: 0,
      particles: [],
    };
    this.config.onBossHealthUpdate(this.boss.health, this.boss.maxHealth);
    
  }

  /** Test hook for scripts: window.__sloopy (state, roll, bomb, hp, players). */
  private hook: unknown = null;
  private exposeHook() {
    (window as unknown as { __sloopy?: unknown }).__sloopy = this.hook = {
      state: () => ({
        phase: this.boss.phase, hp: this.boss.health, roll: this.boss.roll.state, rollX: Math.round(this.boss.roll.x),
        bossX: Math.round(this.boss.x), bossY: Math.round(this.boss.y), puddles: this.puddles.length, bombs: this.miniGoopies.length,
        away: this.boss.away.state, awayT: +this.boss.away.t.toFixed(1), dizzy: +this.boss.dizzy.toFixed(1), enraged: this.boss.enraged,
        littles: this.littles.map(l => ({ x: Math.round(l.x), hp: l.hp, mode: l.mode })),
        p1: { x: Math.round(this.player1.x), y: Math.round(this.player1.y), lives: this.player1.lives, stuck: +this.player1.stuck.toFixed(2), squashed: +this.player1.squashed.toFixed(2) },
        p2: { x: Math.round(this.player2.x), y: Math.round(this.player2.y), lives: this.player2.lives, stuck: +this.player2.stuck.toFixed(2), squashed: +this.player2.squashed.toFixed(2) },
      }),
      roll: () => this.startRoll(),
      bomb: () => this.shootMiniGoopy(),
      away: () => this.startAway(),
      hitLittle: (n: number) => { for (const l of this.littles) l.hp -= n * this.difficultySettings.playerDamage; },
      hp: (fraction: number) => { this.boss.health = this.boss.maxHealth * fraction; },
      heal: () => { this.player1.lives = this.player2.lives = 9; this.player1.isDead = this.player2.isDead = false; },
      place: (n: 1 | 2, x: number) => { const pl = n === 1 ? this.player1 : this.player2; pl.x = x; },
      puddle: (x: number) => this.puddles.push({ x, w: this.PUDDLE_W, life: this.PUDDLE_LIFE, max: this.PUDDLE_LIFE }),
    };
  }

  start() {
    this.exposeHook();
    this.gameStarted = true;
    this.lastTime = performance.now();
    this.gameLoop(this.lastTime);
  }

  /** Unmount: stop the loop, drop window listeners, release the audio context. */
  dispose() {
    const w = window as unknown as { __sloopy?: unknown };
    if (this.hook && w.__sloopy === this.hook) delete w.__sloopy;
    this.stop();
    this.teardown.abort();
    this.audioContext?.close().catch(() => {});
    this.audioContext = null;
  }

  stop() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  restart() {
    this.stop();
    this.init();
    this.start();
  }

  private gameLoop(currentTime: number) {
    const deltaTime = Math.min((currentTime - this.lastTime) / 1000, 0.05);
    this.lastTime = currentTime;

    // the hook always points at the engine that is actually running
    if ((window as unknown as { __sloopy?: unknown }).__sloopy !== this.hook || !this.hook) this.exposeHook();
    this.update(deltaTime);
    this.render();

    this.animationId = requestAnimationFrame((t) => this.gameLoop(t));
  }

  private update(deltaTime: number) {
    // Handle knockout sequence
    if (this.knockout.active) {
      this.updateKnockout(deltaTime);
      this.updateParticles(deltaTime);
      return;
    }
    
    // Handle boss death animation
    if (this.boss.isDying) {
      this.updateDeathAnimation(deltaTime);
      this.updateParticles(deltaTime);
      return;
    }
    
    this.handleInput(deltaTime);
    this.updatePlayer(this.player1, deltaTime);
    this.updatePlayer(this.player2, deltaTime);
    this.updateBoss(deltaTime);
    this.updateProjectiles(deltaTime);
    this.updateMiniGoopies(deltaTime);
    this.updateParticles(deltaTime);
    this.checkCollisions();
    this.checkGameState();
  }

  private handleInput(deltaTime: number) {
    // Player 1: WASD + Space to shoot, S to duck
    if (!this.player1.isDead && (this.player1.stuck > 0 || this.player1.squashed > 0)) {
      this.player1.velocityX = 0;
      this.player1.isDucking = false;
      if (this.player1.squashed <= 0 && this.keys['KeyA']) this.player1.direction = 'left';
      if (this.player1.squashed <= 0 && this.keys['KeyD']) this.player1.direction = 'right';
    }
    if (!this.player1.isDead && this.player1.squashed <= 0 && this.player1.stuck <= 0) {
      if (this.keys['KeyA']) {
        this.player1.velocityX = -this.MOVE_SPEED;
        this.player1.direction = 'left';
      } else if (this.keys['KeyD']) {
        this.player1.velocityX = this.MOVE_SPEED;
        this.player1.direction = 'right';
      } else {
        this.player1.velocityX *= 0.8;
      }

      if (this.keys['KeyW'] && !this.player1.isJumping) {
        this.player1.velocityY = this.JUMP_FORCE;
        this.player1.isJumping = true;
      }

      // Ducking with S key
      this.player1.isDucking = this.keys['KeyS'] && !this.player1.isJumping;

      if (this.keys['Space'] && this.player1.shootCooldown <= 0) {
        this.shoot(this.player1);
        this.player1.shootCooldown = this.SHOOT_COOLDOWN;
      }
    }

    // Player 2: Arrow keys + Enter to shoot, Down to duck
    if (!this.player2.isDead && (this.player2.stuck > 0 || this.player2.squashed > 0)) {
      this.player2.velocityX = 0;
      this.player2.isDucking = false;
      if (this.player2.squashed <= 0 && this.keys['ArrowLeft']) this.player2.direction = 'left';
      if (this.player2.squashed <= 0 && this.keys['ArrowRight']) this.player2.direction = 'right';
    }
    if (!this.player2.isDead && this.player2.squashed <= 0 && this.player2.stuck <= 0) {
      if (this.keys['ArrowLeft']) {
        this.player2.velocityX = -this.MOVE_SPEED;
        this.player2.direction = 'left';
      } else if (this.keys['ArrowRight']) {
        this.player2.velocityX = this.MOVE_SPEED;
        this.player2.direction = 'right';
      } else {
        this.player2.velocityX *= 0.8;
      }

      if (this.keys['ArrowUp'] && !this.player2.isJumping) {
        this.player2.velocityY = this.JUMP_FORCE;
        this.player2.isJumping = true;
      }

      // Ducking with Down arrow
      this.player2.isDucking = this.keys['ArrowDown'] && !this.player2.isJumping;

      if (this.keys['Enter'] && this.player2.shootCooldown <= 0) {
        this.shoot(this.player2);
        this.player2.shootCooldown = this.SHOOT_COOLDOWN;
      }
    }

    // stuck in goo you can still shoot (squashed flat you cannot)
    for (const [pl, key] of [[this.player1, 'Space'], [this.player2, 'Enter']] as const) {
      if (!pl.isDead && pl.stuck > 0 && pl.squashed <= 0 && this.keys[key] && pl.shootCooldown <= 0) {
        this.shoot(pl);
        pl.shootCooldown = this.SHOOT_COOLDOWN;
      }
    }

    // Update cooldowns
    if (this.player1.shootCooldown > 0) this.player1.shootCooldown -= deltaTime;
    if (this.player2.shootCooldown > 0) this.player2.shootCooldown -= deltaTime;
  }

  private shoot(player: Player) {
    this.playSound(800, 0.1);

    const projectile: Projectile = {
      x: player.direction === 'right' ? player.x + player.width : player.x - 15,
      y: player.y + player.height / 2 - 7,
      width: 15,
      height: 15,
      velocityX: player.direction === 'right' ? this.PROJECTILE_SPEED : -this.PROJECTILE_SPEED,
      velocityY: 0,
      isPlayerProjectile: true,
      playerId: player.id,
      active: true,
    };

    this.projectiles.push(projectile);

    // Muzzle flash
    for (let i = 0; i < 4; i++) {
      this.particles.push({
        x: projectile.x,
        y: projectile.y + 7,
        velocityX: (Math.random() - 0.5) * 80 + (player.direction === 'right' ? 40 : -40),
        velocityY: (Math.random() - 0.5) * 80,
        life: 0.15,
        maxLife: 0.15,
        color: player.id === 1 ? '#FFD700' : '#00FFFF',
        size: 3 + Math.random() * 3,
      });
    }
  }

  private updatePlayer(player: Player, deltaTime: number) {
    if (player.isDead) return;

    player.velocityY += this.GRAVITY * deltaTime;
    player.x += player.velocityX * deltaTime;
    player.y += player.velocityY * deltaTime;

    // Ground collision
    if (player.y + player.height > this.GROUND_Y) {
      player.y = this.GROUND_Y - player.height;
      player.velocityY = 0;
      player.isJumping = false;
    }

    // Screen bounds
    if (player.x < 0) player.x = 0;
    if (player.x + player.width > this.canvas.width) {
      player.x = this.canvas.width - player.width;
    }

    if (player.stuck > 0) { player.stuck -= deltaTime; if (player.stuck <= 0) player.stuckImmune = 0.8; }
    else if (player.stuckImmune > 0) player.stuckImmune -= deltaTime;
    if (player.squashed > 0) player.squashed -= deltaTime;
    // a puddle grabs your feet when you are standing in it
    if (player.stuck <= 0 && player.stuckImmune <= 0 && !player.isJumping) {
      const mid = player.x + player.width / 2;
      if (this.puddles.some(pd => Math.abs(mid - pd.x) < pd.w / 2)) {
        player.stuck = this.STUCK_TIME;
        this.playSquish(0.6);
      }
    }

    // Invulnerability
    if (player.isInvulnerable) {
      player.invulnerabilityTimer -= deltaTime;
      if (player.invulnerabilityTimer <= 0) {
        player.isInvulnerable = false;
      }
    }
  }

  private updateBoss(deltaTime: number) {
    // Phase changes based on health
    const healthPercent = this.boss.health / this.boss.maxHealth;
    const previousPhase = this.boss.phase;
    
    if (healthPercent <= 0.3) {
      this.boss.phase = 3;
    } else if (healthPercent <= 0.6) {
      this.boss.phase = 2;
    }

    // Trigger transformation when entering phase 3 (enraged mode)
    if (this.boss.phase === 3 && previousPhase !== 3 && !this.boss.enraged) {
      this.triggerEnragedTransformation();
    }

    // Handle transformation animation
    if (this.boss.isTransforming) {
      this.updateTransformation(deltaTime);
      return; // Don't do other updates during transformation
    }

    // Hit flash
    if (this.boss.hitFlash > 0) {
      this.boss.hitFlash -= deltaTime;
    }

    // Update fist punch attack
    this.updateFistPunch(deltaTime);

    // Squash animation after landing
    if (this.boss.isSquashing) {
      this.boss.squashTimer -= deltaTime;
      // Squash: wide and short
      const squashProgress = 1 - (this.boss.squashTimer / 0.3);
      if (squashProgress < 0.5) {
        // Squashing down
        this.boss.scaleX = 1 + squashProgress * 0.6;
        this.boss.scaleY = 1 - squashProgress * 0.4;
      } else {
        // Bouncing back
        const bounceProgress = (squashProgress - 0.5) * 2;
        this.boss.scaleX = 1.3 - bounceProgress * 0.3;
        this.boss.scaleY = 0.6 + bounceProgress * 0.4;
      }
      
      if (this.boss.squashTimer <= 0) {
        this.boss.isSquashing = false;
        this.boss.scaleX = 1;
        this.boss.scaleY = 1;
      }
    }

    this.updateLittles(deltaTime);
    if (this.updateAway(deltaTime)) return;
    if (this.boss.dizzy > 0) {
      this.boss.dizzy -= deltaTime;
      if (this.boss.dizzy > 0 && !this.boss.isJumping) return;
    }

    // Jumping AI
    this.boss.jumpCooldown -= deltaTime;
    this.boss.punchCooldown -= deltaTime;

    // Decide to punch/shoot or jump
    this.updateRoll(deltaTime);
    if (!this.boss.isJumping && !this.boss.isSquashing && this.boss.roll.state === 'none') {
      // Try to attack if cooldown is ready
      if (this.boss.punchCooldown <= 0) {
        // Jack, Nov 29 2026: one attack per phase. Phase 1 rolls, phase 2
        // throws goo bombs, phase 3 (enraged) does neither: he jumps and squashes.
        if (this.boss.phase === 1) this.startRoll();
        else if (this.boss.phase === 2) this.shootMiniGoopy();
        else if (this.boss.enraged && this.littles.length === 0) this.startAway();
      }
      
      // Jump if not rolling and cooldown ready
      if (this.boss.jumpCooldown <= 0 && this.boss.roll.state === 'none') {
        // Pick a target - aim for a player or random spot
        const targets: { x: number; width: number }[] = [];
        if (!this.player1.isDead) targets.push(this.player1);
        if (!this.player2.isDead) targets.push(this.player2);
        
        if (targets.length > 0) {
          const target = targets[Math.floor(Math.random() * targets.length)];
          // from phase 2 he aims right on top of you, to squash you
          const spread = this.boss.phase >= 2 ? 20 : 100;
          this.boss.targetX = target.x + target.width / 2 - this.boss.width / 2 + (Math.random() - 0.5) * spread;
        } else {
          this.boss.targetX = Math.random() * (this.canvas.width - this.boss.width);
        }

        // Jump towards target - faster when enraged
        const dx = this.boss.targetX - this.boss.x;
        const enragedMultiplier = this.boss.enraged ? 1.5 : 1;
        const baseJumpSpeed = 200 * this.difficultySettings.bossSpeedMultiplier * enragedMultiplier;
        const jumpSpeed = baseJumpSpeed + this.boss.phase * 80;
        this.boss.velocityX = Math.sign(dx) * Math.min(Math.abs(dx) * 2, jumpSpeed);
        this.boss.velocityY = (this.difficultySettings.bossJumpForce - this.boss.phase * 80) * enragedMultiplier;
        this.boss.isJumping = true;
        
        // Cooldown based on phase and difficulty - much faster when enraged
        const enragedCooldownMultiplier = this.boss.enraged ? 0.5 : 1;
        this.boss.jumpCooldown = (this.difficultySettings.bossJumpCooldownBase - this.boss.phase * 0.3) * enragedCooldownMultiplier;
      }
    }

    // Apply physics
    if (this.boss.isJumping) {
      this.boss.velocityY += this.GRAVITY * deltaTime;
      this.boss.x += this.boss.velocityX * deltaTime;
      this.boss.y += this.boss.velocityY * deltaTime;

      // Screen bounds
      if (this.boss.x < 0) {
        this.boss.x = 0;
        this.boss.velocityX *= -0.5;
      }
      if (this.boss.x + this.boss.width > this.canvas.width) {
        this.boss.x = this.canvas.width - this.boss.width;
        this.boss.velocityX *= -0.5;
      }

      // Ground collision - land and squash
      if (this.boss.y + this.boss.height >= this.GROUND_Y) {
        this.boss.y = this.GROUND_Y - this.boss.height;
        this.boss.velocityY = 0;
        this.boss.velocityX = 0;
        this.boss.isJumping = false;
        this.boss.isSquashing = true;
        this.boss.squashTimer = 0.3;
        this.playBounceSound();
        this.config.onSfx?.('squashLand');

        // Landing on somebody squashes them flat
        for (const pl of [this.player1, this.player2]) {
          if (pl.isDead || pl.squashed > 0) continue;
          const under = pl.x + pl.width > this.boss.x + this.boss.width * 0.12 && pl.x < this.boss.x + this.boss.width * 0.88;
          if (under && pl.y + pl.height >= this.GROUND_Y - 30) {
            pl.squashed = this.SQUASH_TIME;
            pl.stuck = 0;
            if (!pl.isInvulnerable) this.playerHit(pl);
            pl.velocityX = 0; pl.velocityY = 0;
            // pushed out from under him so he is not sitting on you
            pl.x = pl.x + pl.width / 2 < this.boss.x + this.boss.width / 2 ? this.boss.x - pl.width * 0.6 : this.boss.x + this.boss.width - pl.width * 0.4;
            pl.x = Math.max(0, Math.min(this.canvas.width - pl.width, pl.x));
            this.playSound(70, 0.35, 'square');
          }
        }

        // Impact particles
        for (let i = 0; i < 10; i++) {
          this.particles.push({
            x: this.boss.x + this.boss.width / 2 + (Math.random() - 0.5) * this.boss.width,
            y: this.GROUND_Y,
            velocityX: (Math.random() - 0.5) * 200,
            velocityY: -Math.random() * 150,
            life: 0.4,
            maxLife: 0.4,
            color: '#8fe04a',
            size: 5 + Math.random() * 5,
          });
        }
      }
    }
  }

  private triggerEnragedTransformation() {
    this.boss.isTransforming = true;
    this.boss.transformTimer = 2.0; // 2 second transformation
    this.boss.isJumping = false;
    this.boss.velocityX = 0;
    this.boss.velocityY = 0;
    this.boss.fistPunch.active = false;
    this.boss.fistPunch.isWindingUp = false;
    this.boss.roll.state = 'none';
    this.boss.away.state = 'none';
    
    // Play dramatic sound
    this.playSound(100, 0.5, 'sawtooth');
    
    // Explosion of particles
    for (let i = 0; i < 30; i++) {
      this.particles.push({
        x: this.boss.x + this.boss.width / 2,
        y: this.boss.y + this.boss.height / 2,
        velocityX: (Math.random() - 0.5) * 400,
        velocityY: (Math.random() - 0.5) * 400,
        life: 1.5,
        maxLife: 1.5,
        color: Math.random() > 0.5 ? '#FF4444' : '#FF8800',
        size: 8 + Math.random() * 8,
      });
    }
  }

  private updateTransformation(deltaTime: number) {
    this.boss.transformTimer -= deltaTime;
    
    const progress = 1 - (this.boss.transformTimer / 2.0);
    
    // Pulsing scale during transformation
    const pulseScale = 1 + Math.sin(progress * Math.PI * 6) * 0.3;
    this.boss.scaleX = pulseScale;
    this.boss.scaleY = pulseScale;
    
    // Gradually increase size
    const sizeMultiplier = 1 + progress * 0.5; // Grow to 1.5x size
    this.boss.width = this.boss.baseWidth * sizeMultiplier;
    this.boss.height = this.boss.baseHeight * sizeMultiplier;
    this.boss.transformScale = sizeMultiplier;
    
    // Keep boss on ground
    this.boss.y = this.GROUND_Y - this.boss.height;
    
    // Spawn angry particles
    if (Math.random() < 0.3) {
      this.particles.push({
        x: this.boss.x + Math.random() * this.boss.width,
        y: this.boss.y + Math.random() * this.boss.height,
        velocityX: (Math.random() - 0.5) * 100,
        velocityY: -Math.random() * 150,
        life: 0.5,
        maxLife: 0.5,
        color: '#FF4444',
        size: 5 + Math.random() * 5,
      });
    }
    
    // Play rumble sounds
    if (Math.random() < 0.1) {
      this.playSound(80 + Math.random() * 40, 0.2, 'sawtooth');
    }
    
    // Finish transformation
    if (this.boss.transformTimer <= 0) {
      this.boss.isTransforming = false;
      this.boss.enraged = true;
      this.boss.scaleX = 1;
      this.boss.scaleY = 1;
      
      // Final size
      this.boss.width = this.boss.baseWidth * 1.5;
      this.boss.height = this.boss.baseHeight * 1.5;
      this.boss.transformScale = 1.5;
      this.boss.y = this.GROUND_Y - this.boss.height;
      
      // Also increase fist punch size
      this.boss.fistPunch.width = 120;
      this.boss.fistPunch.height = 60;
      
      // Explosion effect
      for (let i = 0; i < 40; i++) {
        this.particles.push({
          x: this.boss.x + this.boss.width / 2,
          y: this.boss.y + this.boss.height / 2,
          velocityX: (Math.random() - 0.5) * 500,
          velocityY: (Math.random() - 0.5) * 500,
          life: 1,
          maxLife: 1,
          color: Math.random() > 0.5 ? '#FF0000' : '#FF6600',
          size: 10 + Math.random() * 10,
        });
      }
      
      // Big sound
      this.playSound(60, 0.6, 'square');
    }
  }

  private startAway() {
    this.boss.away = { state: 'spit', t: 0.8, won: false, targetX: 0 };
    this.boss.velocityX = 0;
    this.playSound(180, 0.4, 'sawtooth');
  }

  /** Runs the phase 3 cycle. True while it owns the boss (skip the normal AI). */
  private updateAway(dt: number): boolean {
    const a = this.boss.away;
    if (a.state === 'none') return false;
    a.t -= dt;
    const b = this.boss;
    if (a.state === 'spit') {
      // swelling up, then the little one pops out of his mouth
      b.scaleX = 1 + Math.sin((0.8 - a.t) * 18) * 0.08;
      b.scaleY = 1 - Math.sin((0.8 - a.t) * 18) * 0.08;
      if (a.t <= 0) {
        const mid = b.x + b.width / 2;
        const toward = [this.player1, this.player2].find(pl => !pl.isDead);
        const dir = toward ? Math.sign(toward.x - mid) || 1 : 1;
        const hp = this.difficultySettings.playerDamage * this.LITTLE_HITS;
        this.littles.push({ x: mid - 22, y: b.y + b.height * 0.5, width: 44, height: 44, vx: dir * 200, vy: -420,
          hp, maxHp: hp, mode: 'hop', t: 0.6, spin: 0, flash: 0, onGround: false });
        this.playSquish(0.8);
        b.scaleX = 1; b.scaleY = 1;
        a.state = 'leap'; a.t = 0;
      }
      return true;
    }
    if (a.state === 'leap') {
      // straight up through the ceiling
      b.y -= 1100 * dt;
      b.scaleX = 0.85; b.scaleY = 1.2;
      if (b.y + b.height < -60) { a.state = 'away'; a.t = this.AWAY_TIME; b.scaleX = 1; b.scaleY = 1; }
      return true;
    }
    if (a.state === 'away') {
      if (this.littles.length === 0) { a.won = true; a.t = 0; }
      if (a.t <= 0) {
        // pick where he lands: on one of you
        const targets = [this.player1, this.player2].filter(pl => !pl.isDead);
        const tgt = targets[Math.floor(Math.random() * targets.length)];
        const cx = tgt ? tgt.x + tgt.width / 2 : this.canvas.width / 2;
        a.targetX = Math.max(0, Math.min(this.canvas.width - b.width, cx - b.width / 2));
        a.state = 'warn'; a.t = this.WARN_TIME;
      }
      return true;
    }
    if (a.state === 'warn' && a.t <= 0) {
      // he comes crashing down; the normal landing squashes whoever is under him
      b.x = a.targetX; b.y = -b.height - 20;
      b.velocityX = 0; b.velocityY = 500;
      b.isJumping = true;
      // the little one, if it is still about, jumps back into him
      this.littles = [];
      if (a.won) b.dizzy = this.DIZZY_TIME;
      b.punchCooldown = a.won ? this.DIZZY_TIME + 1.5 : 1.5;
      b.jumpCooldown = a.won ? this.DIZZY_TIME + 0.5 : 0.8;
      a.state = 'none';
      return false;
    }
    return a.state === 'warn';
  }

  private updateLittles(dt: number) {
    for (const l of this.littles) {
      if (l.flash > 0) l.flash -= dt;
      l.t -= dt;
      l.vy += this.GRAVITY * dt;
      l.x += l.vx * dt; l.y += l.vy * dt;
      if (l.x < 0) { l.x = 0; l.vx = Math.abs(l.vx); }
      if (l.x + l.width > this.canvas.width) { l.x = this.canvas.width - l.width; l.vx = -Math.abs(l.vx); }
      l.onGround = l.y + l.height >= this.GROUND_Y;
      if (l.onGround) { l.y = this.GROUND_Y - l.height; l.vy = 0; }
      if (l.mode === 'roll') {
        l.spin += l.vx * dt / (l.width / 2);
        if (Math.random() < 0.3) this.particles.push({ x: l.x + l.width / 2, y: this.GROUND_Y - 3, velocityX: -l.vx * 0.3, velocityY: -60 - Math.random() * 60, life: 0.3, maxLife: 0.3, color: '#8fe04a', size: 2 + Math.random() * 3 });
      } else if (l.onGround) {
        l.vx *= 0.85;
      }
      if (l.t <= 0 && l.onGround) {
        // all it does is hop and roll, at whichever of you is nearer
        const targets = [this.player1, this.player2].filter(pl => !pl.isDead);
        const mid = l.x + l.width / 2;
        const tgt = targets.sort((p, q) => Math.abs(p.x - mid) - Math.abs(q.x - mid))[0];
        const dir = tgt ? Math.sign(tgt.x + tgt.width / 2 - mid) || 1 : 1;
        if (l.mode === 'hop' && Math.random() < 0.45) {
          l.mode = 'roll'; l.vx = dir * 340; l.t = 1.4;
        } else {
          l.mode = 'hop'; l.vy = -560; l.vx = dir * (150 + Math.random() * 90); l.t = 0.35;
          this.playSound(420, 0.08, 'sine');
        }
      }
      // touching it hurts
      for (const pl of [this.player1, this.player2]) {
        if (pl.isDead || pl.isInvulnerable) continue;
        const box = { x: l.x + 6, y: l.y + 6, width: l.width - 12, height: l.height - 8 };
        if (this.rectIntersect(this.getPlayerHitbox(pl), box)) this.playerHit(pl);
      }
    }
    // shots
    for (const p of this.projectiles) {
      if (!p.active || !p.isPlayerProjectile) continue;
      for (const l of this.littles) {
        if (l.hp > 0 && this.rectIntersect(p, l)) {
          p.active = false;
          l.hp -= this.difficultySettings.playerDamage; l.flash = 0.1;
          this.score += Math.floor(5 * this.difficultySettings.scoreMultiplier);
          this.config.onScoreUpdate(this.score);
          this.playSound(500, 0.08, 'triangle');
          if (l.hp <= 0) {
            this.playSquish(1);
            for (let i = 0; i < 16; i++) this.particles.push({ x: l.x + l.width / 2, y: l.y + l.height / 2, velocityX: (Math.random() - 0.5) * 320, velocityY: -Math.random() * 280, life: 0.6, maxLife: 0.6, color: Math.random() > 0.5 ? '#8fe04a' : '#d8ff9a', size: 4 + Math.random() * 5 });
          }
          break;
        }
      }
    }
    this.littles = this.littles.filter(l => l.hp > 0);
  }

  private wheelD() { return this.boss.enraged ? this.WHEEL_D_ENRAGED : this.WHEEL_D; }

  private startRoll() {
    const targets = [this.player1, this.player2].filter(pl => !pl.isDead);
    if (targets.length === 0) return;
    const target = targets[Math.floor(Math.random() * targets.length)];
    const mid = this.boss.x + this.boss.width / 2;
    let dir = target.x + target.width / 2 < mid ? -1 : 1;
    // too close to the wall that way: roll the other way
    if ((dir < 0 && mid < 140) || (dir > 0 && mid > this.canvas.width - 140)) dir = -dir;
    this.boss.roll = { state: 'curl', t: this.CURL_TIME, dir, x: mid, spin: 0 };
    this.playSound(220, 0.3, 'sawtooth');
    this.config.onSfx?.('punchWindup');
  }

  private updateRoll(dt: number) {
    const r = this.boss.roll;
    if (r.state === 'none') return;
    const d = this.wheelD();
    r.t -= dt;
    if (r.state === 'curl') {
      r.spin -= r.dir * dt * 3;
      if (r.t <= 0) { r.state = 'roll'; this.config.onSfx?.('punchHit'); }
    } else if (r.state === 'roll') {
      const v = (this.boss.enraged ? this.WHEEL_SPEED_ENRAGED : this.WHEEL_SPEED) * this.difficultySettings.bossSpeedMultiplier;
      r.x += r.dir * v * dt;
      r.spin += r.dir * v * dt / (d / 2);
      // goo flicked up off the floor
      if (Math.random() < 0.5) {
        this.particles.push({ x: r.x - r.dir * d * 0.4, y: this.GROUND_Y - 4, velocityX: -r.dir * (60 + Math.random() * 80), velocityY: -80 - Math.random() * 120,
          life: 0.4, maxLife: 0.4, color: this.boss.enraged ? '#a63bd6' : '#8fe04a', size: 3 + Math.random() * 4 });
      }
      const lo = d / 2, hi = this.canvas.width - d / 2;
      if (r.x <= lo || r.x >= hi) {
        r.x = Math.max(lo, Math.min(hi, r.x));
        r.state = 'uncurl'; r.t = this.UNCURL_TIME;
        this.playBounceSound();
        const enragedCooldownMultiplier = this.boss.enraged ? 0.5 : 1;
        this.boss.punchCooldown = (this.difficultySettings.bossPunchCooldownBase - this.boss.phase * 0.4) * enragedCooldownMultiplier;
        this.boss.jumpCooldown = Math.max(this.boss.jumpCooldown, 0.4);
      }
    } else if (r.state === 'uncurl' && r.t <= 0) {
      r.state = 'none';
    }
    // his body follows the wheel, kept on screen
    this.boss.x = Math.max(0, Math.min(this.canvas.width - this.boss.width, r.x - this.boss.width / 2));
  }

  /** What hurts you to touch: the wheel while rolling, his whole body otherwise. */
  private bossHurtBox() {
    if (this.boss.away.state !== 'none') return { x: -9999, y: -9999, width: 0, height: 0 };
    const r = this.boss.roll;
    if (r.state === 'roll' || r.state === 'curl') {
      const d = this.wheelD();
      return { x: r.x - d / 2 + 6, y: this.GROUND_Y - d + 6, width: d - 12, height: d - 6 };
    }
    return this.boss;
  }

  private findNearbyPlayer(): Player | null {
    // Larger punch range when enraged (bigger boss)
    const punchRange = this.boss.enraged ? 280 : 200;
    const players: Player[] = [];
    
    if (!this.player1.isDead) {
      const dist = Math.abs(this.player1.x - this.boss.x);
      if (dist < punchRange) players.push(this.player1);
    }
    if (!this.player2.isDead) {
      const dist = Math.abs(this.player2.x - this.boss.x);
      if (dist < punchRange) players.push(this.player2);
    }
    
    if (players.length === 0) return null;
    return players[Math.floor(Math.random() * players.length)];
  }

  private startFistPunch(targetPlayer: Player) {
    const punch = this.boss.fistPunch;
    punch.isWindingUp = true;
    // Faster windup when enraged
    punch.windupTimer = this.boss.enraged ? 0.3 : 0.5;
    punch.direction = targetPlayer.x < this.boss.x + this.boss.width / 2 ? 'left' : 'right';
    this.playSound(200, 0.2, 'sawtooth'); // Warning sound
    this.config.onSfx?.('punchWindup');
  }

  private updateFistPunch(deltaTime: number) {
    const punch = this.boss.fistPunch;
    
    // Wind up phase - boss prepares the punch
    if (punch.isWindingUp) {
      punch.windupTimer -= deltaTime;
      if (punch.windupTimer <= 0) {
        // Launch the punch!
        punch.isWindingUp = false;
        punch.active = true;
        punch.timer = 0.3; // Punch duration
        punch.y = this.boss.y + this.boss.height / 2 - punch.height / 2;
        
        if (punch.direction === 'left') {
          punch.x = this.boss.x - punch.width;
        } else {
          punch.x = this.boss.x + this.boss.width;
        }
        
        this.playSound(150, 0.3, 'square'); // Punch sound
        // Faster punch cooldown when enraged
        const enragedCooldownMultiplier = this.boss.enraged ? 0.4 : 1;
        this.boss.punchCooldown = (this.difficultySettings.bossPunchCooldownBase - this.boss.phase * 0.4) * enragedCooldownMultiplier;
      }
    }
    
    // Active punch phase
    if (punch.active) {
      punch.timer -= deltaTime;
      
      // Update punch position to follow boss
      punch.y = this.boss.y + this.boss.height / 2 - punch.height / 2;
      if (punch.direction === 'left') {
        punch.x = this.boss.x - punch.width;
      } else {
        punch.x = this.boss.x + this.boss.width;
      }
      
      if (punch.timer <= 0) {
        punch.active = false;
      }
    }
  }

  private updateProjectiles(deltaTime: number) {
    for (const p of this.projectiles) {
      if (!p.active) continue;

      p.x += p.velocityX * deltaTime;
      p.y += p.velocityY * deltaTime;

      // Remove if off screen
      if (p.x < -20 || p.x > this.canvas.width + 20 || p.y < -20 || p.y > this.canvas.height + 20) {
        p.active = false;
      }
    }

    this.projectiles = this.projectiles.filter(p => p.active);
  }

  /**
   * Slime bombs (Jack, Nov 29 2026): phase 2 only, always a pair, lobbed
   * toward both of you. They never hurt:
   * they splat, squish flat and leave a puddle that sticks you to the floor.
   */
  private shootMiniGoopy() {
    const targets: Player[] = [];
    if (!this.player1.isDead) targets.push(this.player1);
    if (!this.player2.isDead) targets.push(this.player2);
    if (targets.length === 0) return;

    const count = 2;
    const mid = this.boss.x + this.boss.width / 2;
    for (let i = 0; i < count; i++) {
      // alternate between the two of you (or both at the one left standing)
      const target = targets[i % targets.length];
      const dx = target.x + target.width / 2 - mid;
      const dir = Math.sign(dx) || (i % 2 ? 1 : -1);
      // land near the target, the second of each pair a little short or long
      const reach = Math.abs(dx) * (i < 2 ? 1 : 0.6) + (i % 2 ? 60 : -40);
      const flight = 1.0;
      this.miniGoopies.push({
        x: mid - 25,
        y: this.boss.y + this.boss.height / 2 - 25,
        width: 50,
        height: 50,
        velocityX: dir * Math.max(80, Math.min(520, reach / flight)),
        velocityY: -260 - i * 40,
        active: true,
        fuseTimer: 1.2 + i * 0.12,
        isExploding: false,
        explosionTimer: 0.5,
      });
    }

    this.boss.punchCooldown = this.difficultySettings.bossPunchCooldownBase * 0.7;
    this.playSound(250, 0.2, 'sine');
  }

  /** A wet squelch: a noise burst through a falling filter over a sagging low note. */
  private playSquish(loud = 1) {
    const ac = this.audioContext;
    if (!ac) return;
    const t = ac.currentTime;
    const len = Math.floor(ac.sampleRate * 0.35);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const noise = ac.createBufferSource(); noise.buffer = buf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
    bp.frequency.setValueAtTime(1400, t); bp.frequency.exponentialRampToValueAtTime(180, t + 0.3);
    const ng = ac.createGain(); ng.gain.setValueAtTime(0.35 * loud, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    noise.connect(bp); bp.connect(ng); ng.connect(ac.destination);
    const osc = ac.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(260, t); osc.frequency.exponentialRampToValueAtTime(70, t + 0.25);
    const og = ac.createGain(); og.gain.setValueAtTime(0.18 * loud, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(og); og.connect(ac.destination);
    noise.start(t); noise.stop(t + 0.36); osc.start(t); osc.stop(t + 0.3);
  }

  private updateMiniGoopies(deltaTime: number) {
    for (const mg of this.miniGoopies) {
      if (!mg.active) continue;
      
      if (mg.isExploding) {
        // Handle explosion
        mg.explosionTimer -= deltaTime;
        if (mg.explosionTimer <= 0) {
          mg.active = false;
        }
      } else {
        // Move the mini goopy
        mg.x += mg.velocityX * deltaTime;
        mg.y += mg.velocityY * deltaTime;
        mg.velocityY += 400 * deltaTime; // Gravity
        
        // Bounce off ground
        if (mg.y + mg.height >= this.GROUND_Y) {
          mg.y = this.GROUND_Y - mg.height;
          mg.velocityY = -Math.abs(mg.velocityY) * 0.5;
          mg.velocityX *= 0.8;
        }
        
        // Screen bounds
        if (mg.x < 0) {
          mg.x = 0;
          mg.velocityX *= -0.5;
        }
        if (mg.x + mg.width > this.canvas.width) {
          mg.x = this.canvas.width - mg.width;
          mg.velocityX *= -0.5;
        }
        
        // Count down fuse
        mg.fuseTimer -= deltaTime;
        if (mg.fuseTimer <= 0) {
          // SPLAT! No damage, just goo
          mg.isExploding = true;
          mg.explosionTimer = 0.5;
          const cx = Math.max(40, Math.min(this.canvas.width - 40, mg.x + mg.width / 2));
          this.puddles.push({ x: cx, w: this.PUDDLE_W, life: this.PUDDLE_LIFE, max: this.PUDDLE_LIFE });
          this.playSquish();
          for (let i = 0; i < 18; i++) {
            const angle = -Math.PI * (0.05 + 0.9 * i / 17);
            this.particles.push({
              x: mg.x + mg.width / 2,
              y: mg.y + mg.height * 0.8,
              velocityX: Math.cos(angle) * (120 + Math.random() * 120),
              velocityY: Math.sin(angle) * (120 + Math.random() * 140),
              life: 0.5,
              maxLife: 0.5,
              color: Math.random() > 0.5 ? '#8fe04a' : '#4fb02a',
              size: 5 + Math.random() * 6,
            });
          }
          // anybody it splats right next to is stuck at once
          for (const player of [this.player1, this.player2]) {
            if (player.isDead || player.squashed > 0) continue;
            const pcx = player.x + player.width / 2;
            if (Math.abs(pcx - cx) < 70 && player.y + player.height > this.GROUND_Y - 90) {
              player.stuck = this.STUCK_TIME; player.stuckImmune = 0;
            }
          }
        }
      }
    }
    
    this.miniGoopies = this.miniGoopies.filter(mg => mg.active);
    for (const pd of this.puddles) pd.life -= deltaTime;
    this.puddles = this.puddles.filter(pd => pd.life > 0);
  }

  private updateParticles(deltaTime: number) {
    for (const p of this.particles) {
      p.x += p.velocityX * deltaTime;
      p.y += p.velocityY * deltaTime;
      p.velocityY += 300 * deltaTime; // Gravity on particles
      p.life -= deltaTime;
    }

    this.particles = this.particles.filter(p => p.life > 0);
  }

  private checkCollisions() {
    // Player projectiles hitting boss
    for (const p of this.projectiles) {
      if (!p.active || !p.isPlayerProjectile) continue;

      if (this.rectIntersect(p, this.bossHurtBox())) {
        p.active = false;
        this.boss.health -= this.difficultySettings.playerDamage;
        this.boss.hitFlash = 0.1;
        this.score += Math.floor(10 * this.difficultySettings.scoreMultiplier);
        this.config.onScoreUpdate(this.score);
        this.config.onBossHealthUpdate(this.boss.health, this.boss.maxHealth);
        this.playSound(300, 0.15, 'triangle');

        // Hit particles
        for (let i = 0; i < 5; i++) {
          this.particles.push({
            x: p.x,
            y: p.y,
            velocityX: (Math.random() - 0.5) * 150,
            velocityY: (Math.random() - 0.5) * 150,
            life: 0.3,
            maxLife: 0.3,
            color: '#8fe04a',
            size: 4 + Math.random() * 4,
          });
        }
      }
    }

    // Boss hitting players
    const checkPlayerBossCollision = (player: Player) => {
      if (player.isDead || player.isInvulnerable) return;

      if (this.rectIntersect(this.getPlayerHitbox(player), this.bossHurtBox())) {
        this.playerHit(player);
      }
    };

    checkPlayerBossCollision(this.player1);
    checkPlayerBossCollision(this.player2);

    // Fist punch hitting players (can be ducked!)
    if (this.boss.fistPunch.active) {
      const checkPunchCollision = (player: Player) => {
        if (player.isDead || player.isInvulnerable) return;
        
        // If player is ducking, they avoid the punch!
        if (player.isDucking) return;
        
        const playerHitbox = this.getPlayerHitbox(player);
        if (this.rectIntersect(playerHitbox, this.boss.fistPunch)) {
          this.config.onSfx?.('punchHit');
          this.playerHit(player);
        }
      };
      
      checkPunchCollision(this.player1);
      checkPunchCollision(this.player2);
    }
  }

  private getPlayerHitbox(player: Player): { x: number; y: number; width: number; height: number } {
    if (player.isDucking) {
      // When ducking, hitbox is half height and positioned at the bottom
      return {
        x: player.x,
        y: player.y + player.height / 2,
        width: player.width * 1.2, // Slightly wider when ducking
        height: player.height / 2,
      };
    }
    return {
      x: player.x,
      y: player.y,
      width: player.width,
      height: player.height,
    };
  }

  private playerHit(player: Player) {
    player.lives--;
    player.isInvulnerable = true;
    player.invulnerabilityTimer = 2;
    this.config.onPlayerHit(player.id, player.lives);
    this.config.onSfx?.('playerHit');
    this.playSound(200, 0.3, 'sawtooth');

    // Knockback, unless the goo holds you to the floor
    if (player.stuck <= 0 && player.squashed <= 0) {
      player.velocityY = -400;
      player.velocityX = player.x < this.boss.x ? -300 : 300;
    }

    if (player.lives <= 0) {
      player.isDead = true;
    }
  }

  private checkGameState() {
    // If knockout is active, don't check anything else
    if (this.knockout.active) return;
    
    // Victory - start death animation instead of immediately ending
    if (this.boss.health <= 0 && !this.boss.isDying) {
      this.startBossDeathAnimation();
      return;
    }

    // Game over if both players dead
    if (this.player1.isDead && this.player2.isDead) {
      this.config.onGameOver();
      this.stop();
    }
  }

  private startBossDeathAnimation() {
    this.boss.isDying = true;
    this.boss.deathTimer = 0;
    this.boss.deathRotation = 0;
    this.boss.deathScale = 1;
    
    // Play death sound
    this.playSound(400, 0.3, 'sine');
    this.playSound(300, 0.4, 'sine');
  }

  private spawnStarParticles(x: number, y: number, count: number) {
    const colors = ['#FFD700', '#FF6B6B', '#4ECDC4', '#45B7D1', '#96E6A1', '#FF9F43', '#EE5A24', '#A55EEA'];
    
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 / count) * i + Math.random() * 0.5;
      const speed = 200 + Math.random() * 400;
      
      this.particles.push({
        x,
        y,
        velocityX: Math.cos(angle) * speed,
        velocityY: Math.sin(angle) * speed - 150,
        life: 1.5 + Math.random() * 1,
        maxLife: 1.5 + Math.random() * 1,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 8 + Math.random() * 12,
        isStar: true,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 10,
      });
    }
  }

  private startKnockout() {
    this.knockout = {
      active: true,
      timer: 0,
      phase: 'slowmo',
      textScale: 0,
      textY: -200,
      shakeIntensity: 0,
      particles: [],
    };
    
    // Spawn knockout celebration particles
    const colors = ['#FFD700', '#FFA500', '#FF6347', '#FFFF00'];
    for (let i = 0; i < 50; i++) {
      this.knockout.particles.push({
        x: Math.random() * this.canvas.width,
        y: -50 - Math.random() * 200,
        velocityX: (Math.random() - 0.5) * 100,
        velocityY: 100 + Math.random() * 200,
        life: 3,
        maxLife: 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 4 + Math.random() * 8,
        isStar: Math.random() > 0.5,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 5,
      });
    }
  }

  private updateDeathAnimation(deltaTime: number) {
    if (!this.boss.isDying) return;
    
    this.boss.deathTimer += deltaTime;
    
    const spinDuration = 1.5;
    const shrinkDuration = 0.8;
    const explodeDuration = 0.3;
    const totalDeathTime = spinDuration + shrinkDuration + explodeDuration;
    
    if (this.boss.deathTimer < spinDuration) {
      // Phase 1: Spinning rapidly with dizzy expression
      const spinProgress = this.boss.deathTimer / spinDuration;
      this.boss.deathRotation += deltaTime * (5 + spinProgress * 25); // Accelerating spin
      
      // Wobble scale for dizzy effect
      this.boss.scaleX = 1 + Math.sin(this.boss.deathTimer * 20) * 0.1;
      this.boss.scaleY = 1 + Math.cos(this.boss.deathTimer * 20) * 0.1;
      
    } else if (this.boss.deathTimer < spinDuration + shrinkDuration) {
      // Phase 2: Shrinking while still spinning
      const shrinkProgress = (this.boss.deathTimer - spinDuration) / shrinkDuration;
      this.boss.deathRotation += deltaTime * 30;
      this.boss.deathScale = 1 - shrinkProgress * 0.8;
      this.boss.scaleX = this.boss.deathScale;
      this.boss.scaleY = this.boss.deathScale;
      
      // Rise up slightly
      this.boss.y -= deltaTime * 50;
      
    } else if (this.boss.deathTimer < totalDeathTime) {
      // Phase 3: Explosion
      if (this.boss.deathScale > 0.1) {
        this.boss.deathScale = 0;
        this.boss.scaleX = 0;
        this.boss.scaleY = 0;
        
        // Big star explosion
        this.spawnStarParticles(
          this.boss.x + this.boss.width / 2,
          this.boss.y + this.boss.height / 2,
          40
        );
        
        // Play explosion sound
        this.playSound(150, 0.5, 'sawtooth');
        this.playSound(100, 0.6, 'sine');
      }
      
    } else {
      // Start knockout sequence
      this.startKnockout();
    }
  }

  private updateKnockout(deltaTime: number) {
    if (!this.knockout.active) return;
    
    this.knockout.timer += deltaTime;
    
    // Update knockout particles
    for (const p of this.knockout.particles) {
      p.x += p.velocityX * deltaTime;
      p.y += p.velocityY * deltaTime;
      p.velocityY += 50 * deltaTime; // Light gravity
      p.life -= deltaTime;
      if (p.rotation !== undefined && p.rotationSpeed !== undefined) {
        p.rotation += p.rotationSpeed * deltaTime;
      }
    }
    this.knockout.particles = this.knockout.particles.filter(p => p.life > 0);
    
    switch (this.knockout.phase) {
      case 'slowmo':
        // Brief slow-mo moment (0.3 seconds)
        if (this.knockout.timer > 0.3) {
          this.knockout.phase = 'slam';
          this.knockout.timer = 0;
        }
        break;
        
      case 'slam':
        // Text slams down (0.4 seconds)
        const slamProgress = Math.min(this.knockout.timer / 0.4, 1);
        // Elastic easing for slam effect
        const elastic = slamProgress < 1 
          ? 1 - Math.pow(2, -10 * slamProgress) * Math.cos((slamProgress * 10 - 0.75) * (2 * Math.PI) / 3)
          : 1;
        
        this.knockout.textY = -200 + elastic * (this.canvas.height / 2 + 200);
        this.knockout.textScale = elastic * 1.2;
        
        if (slamProgress >= 1) {
          this.knockout.shakeIntensity = 20;
          this.knockout.phase = 'hold';
          this.knockout.timer = 0;
          
          // Play slam sound
          this.playSound(80, 0.3, 'sine');
          this.playSound(60, 0.4, 'triangle');
        }
        break;
        
      case 'hold':
        // Screen shake decreases
        this.knockout.shakeIntensity = Math.max(0, this.knockout.shakeIntensity - deltaTime * 40);
        this.knockout.textScale = 1 + Math.sin(this.knockout.timer * 3) * 0.05;
        
        // Hold for 2 seconds then trigger victory
        if (this.knockout.timer > 2) {
          this.knockout.phase = 'done';
          this.config.onVictory();
          this.stop();
        }
        break;
    }
  }

  private rectIntersect(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  private render() {
    const ctx = this.ctx;

    // Apply screen shake for knockout
    ctx.save();
    if (this.knockout.shakeIntensity > 0) {
      const shakeX = (Math.random() - 0.5) * this.knockout.shakeIntensity;
      const shakeY = (Math.random() - 0.5) * this.knockout.shakeIntensity;
      ctx.translate(shakeX, shakeY);
    }

    // Background gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    gradient.addColorStop(0, '#1a1a2e');
    gradient.addColorStop(1, '#16213e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Ground
    ctx.fillStyle = '#2d4a3e';
    ctx.fillRect(0, this.GROUND_Y, this.canvas.width, this.canvas.height - this.GROUND_Y);
    ctx.fillStyle = '#3d5a4e';
    ctx.fillRect(0, this.GROUND_Y, this.canvas.width, 5);

    // Particles (behind entities) - render stars specially
    this.renderParticles();

    // Boss (only if not fully dead)
    if (this.boss.deathScale > 0) {
      this.renderBoss();
    }

    // Sticky slime puddles
    for (const pd of this.puddles) drawPuddle(this.ctx, pd.x, this.GROUND_Y, pd.w, pd.life / pd.max, performance.now() / 1000);

    // Players
    this.renderPlayer(this.player1, '#FFD700');
    this.renderPlayer(this.player2, '#00FFFF');

    // Projectiles
    for (const p of this.projectiles) {
      if (!p.active) continue;
      
      const img = this.images['projectile'];
      if (img) {
        ctx.drawImage(img, p.x, p.y, p.width, p.height);
      } else {
        ctx.fillStyle = p.playerId === 1 ? '#FFD700' : '#00FFFF';
        ctx.beginPath();
        ctx.arc(p.x + p.width / 2, p.y + p.height / 2, p.width / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mini Goopies
    this.renderMiniGoopies();
    this.renderPhase3();

    // UI
    this.renderUI();
    
    ctx.restore();

    // Render knockout on top of everything (outside screen shake)
    if (this.knockout.active) {
      this.renderKnockout();
    }
  }

  private renderParticles() {
    const ctx = this.ctx;
    
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.life / p.maxLife;
      
      if (p.isStar) {
        // Render as a star
        ctx.translate(p.x, p.y);
        if (p.rotation !== undefined) {
          ctx.rotate(p.rotation);
        }
        ctx.fillStyle = p.color;
        this.drawStar(ctx, 0, 0, 5, p.size, p.size / 2);
      } else {
        // Regular circle particle
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      
      ctx.restore();
    }
  }

  private drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerRadius: number, innerRadius: number) {
    let rot = Math.PI / 2 * 3;
    let x = cx;
    let y = cy;
    const step = Math.PI / spikes;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    
    for (let i = 0; i < spikes; i++) {
      x = cx + Math.cos(rot) * outerRadius;
      y = cy + Math.sin(rot) * outerRadius;
      ctx.lineTo(x, y);
      rot += step;

      x = cx + Math.cos(rot) * innerRadius;
      y = cy + Math.sin(rot) * innerRadius;
      ctx.lineTo(x, y);
      rot += step;
    }
    
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
    ctx.fill();
  }

  private renderKnockout() {
    const ctx = this.ctx;
    
    // Semi-transparent overlay during slowmo
    if (this.knockout.phase === 'slowmo') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    
    // Render knockout particles
    for (const p of this.knockout.particles) {
      ctx.save();
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.translate(p.x, p.y);
      if (p.rotation !== undefined) {
        ctx.rotate(p.rotation);
      }
      ctx.fillStyle = p.color;
      
      if (p.isStar) {
        this.drawStar(ctx, 0, 0, 5, p.size, p.size / 2);
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }
    
    // Draw KNOCKOUT text
    if (this.knockout.phase !== 'slowmo') {
      ctx.save();
      
      const centerX = this.canvas.width / 2;
      const textY = this.knockout.textY;
      
      // Text shadow/glow
      ctx.shadowColor = '#FF6B00';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 5;
      
      // Main text
      ctx.font = `bold ${72 * this.knockout.textScale}px Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      // Gold gradient
      const textGradient = ctx.createLinearGradient(centerX - 200, textY - 40, centerX + 200, textY + 40);
      textGradient.addColorStop(0, '#FFD700');
      textGradient.addColorStop(0.3, '#FFEF5C');
      textGradient.addColorStop(0.5, '#FFFFFF');
      textGradient.addColorStop(0.7, '#FFEF5C');
      textGradient.addColorStop(1, '#FFD700');
      
      // Stroke
      ctx.strokeStyle = '#8B4513';
      ctx.lineWidth = 8 * this.knockout.textScale;
      ctx.strokeText('A KNOCKOUT!', centerX, textY);
      
      // Fill with gradient
      ctx.fillStyle = textGradient;
      ctx.fillText('A KNOCKOUT!', centerX, textY);
      
      // Inner highlight
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.font = `bold ${72 * this.knockout.textScale}px Impact, sans-serif`;
      ctx.fillText('A KNOCKOUT!', centerX, textY - 2);
      
      ctx.restore();
    }
  }

  private renderBoss() {
    const ctx = this.ctx;
    const boss = this.boss;

    ctx.save();
    
    // Apply squash/stretch and death animation transformation
    const centerX = boss.x + boss.width / 2;
    const centerY = boss.y + boss.height / 2;
    
    ctx.translate(centerX, centerY);
    
    // Death rotation
    if (boss.isDying) {
      ctx.rotate(boss.deathRotation);
    }
    
    ctx.scale(boss.scaleX, boss.scaleY);
    ctx.translate(-centerX, -centerY);

    // Hit flash
    if (boss.hitFlash > 0 && !boss.isDying) {
      ctx.globalAlpha = 0.5 + Math.sin(performance.now() * 0.05) * 0.5;
    }

    // Enraged color overlay
    const isEnragedOrTransforming = boss.enraged || boss.isTransforming;
    
    const r = boss.roll;
    const now = performance.now() / 1000;
    if (r.state === 'roll' || r.state === 'curl' || r.state === 'uncurl') {
      // curling up: the body shrinks into the wheel; uncurling: back out
      const d = this.wheelD();
      const k = r.state === 'curl' ? Math.min(1, 1 - r.t / this.CURL_TIME) : r.state === 'uncurl' ? Math.max(0, r.t / this.UNCURL_TIME) : 1;
      if (k < 1) {
        ctx.save();
        ctx.globalAlpha *= 1 - k;
        drawSloopy(ctx, boss.x, boss.y + boss.height * k * 0.4, boss.width, boss.height * (1 - k * 0.4),
          { t: now, enraged: boss.enraged, transforming: boss.isTransforming, dying: false, windup: k, look: r.dir });
        ctx.restore();
      }
      if (k > 0) {
        ctx.save();
        ctx.globalAlpha *= Math.min(1, k * 1.5);
        drawSlimeWheel(ctx, r.x, this.GROUND_Y, d * (0.7 + 0.3 * k), r.spin, now, boss.enraged, r.state === 'roll' ? r.dir : 0);
        ctx.restore();
      }
    } else {
      const mid = boss.x + boss.width / 2;
      const targets = [this.player1, this.player2].filter(pl => !pl.isDead);
      const look = targets.length ? Math.sign(targets[0].x - mid) : 0;
      drawSloopy(ctx, boss.x, boss.y, boss.width, boss.height,
        { t: now, enraged: boss.enraged, transforming: boss.isTransforming, dying: boss.isDying, windup: 0, look });
    }
    ctx.restore();

    // Don't render fist punch or name during death
    if (boss.isDying) return;

    // Warning before he rolls
    if (boss.roll.state === 'curl') {
      ctx.save();
      ctx.globalAlpha = 0.6 + Math.sin(performance.now() * 0.02) * 0.3;
      ctx.fillStyle = '#ffdf3a';
      const wx = boss.roll.x + boss.roll.dir * (boss.width / 2 + 50);
      const wy = this.GROUND_Y - 40;
      ctx.beginPath();
      ctx.moveTo(wx - boss.roll.dir * 30, wy - 20); ctx.lineTo(wx + boss.roll.dir * 30, wy); ctx.lineTo(wx - boss.roll.dir * 30, wy + 20);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a1a1a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('JUMP!', wx, wy - 28);
      ctx.restore();
    }

    // Boss name with enraged indicator
    ctx.fillStyle = boss.enraged ? '#FF4444' : 'white';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    const bossName = boss.enraged ? '😡 SLOOPY 😡' : '🟢 SLOOPY 🟢';
    const nameY = boss.roll.state === 'roll' ? this.GROUND_Y - this.wheelD() - 12 : boss.y - 10;
    ctx.fillText(bossName, boss.x + boss.width / 2, nameY);
    
    // Enraged visual effect - pulsing aura
    if (boss.enraged && !boss.isTransforming && boss.roll.state === 'none') {
      ctx.save();
      ctx.globalAlpha = 0.2 + Math.sin(performance.now() * 0.005) * 0.1;
      ctx.strokeStyle = '#FF0000';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(
        boss.x + boss.width / 2,
        boss.y + boss.height / 2,
        boss.width / 2 + 10,
        boss.height / 2 + 10,
        0, 0, Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderFistPunch() {
    const ctx = this.ctx;
    const punch = this.boss.fistPunch;
    
    // Draw wind-up warning
    if (punch.isWindingUp) {
      ctx.save();
      ctx.globalAlpha = 0.5 + Math.sin(performance.now() * 0.02) * 0.3;
      ctx.fillStyle = '#FF4444';
      
      const warningX = punch.direction === 'left' 
        ? this.boss.x - 100 
        : this.boss.x + this.boss.width;
      const warningY = this.boss.y + this.boss.height / 2 - 20;
      
      // Warning indicator
      ctx.beginPath();
      ctx.moveTo(warningX + (punch.direction === 'left' ? 80 : 0), warningY);
      ctx.lineTo(warningX + (punch.direction === 'left' ? 80 : 0), warningY + 40);
      ctx.lineTo(warningX + (punch.direction === 'left' ? 0 : 80), warningY + 20);
      ctx.closePath();
      ctx.fill();
      
      // "!" warning text
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', warningX + 40, warningY + 28);
      ctx.restore();
    }
    
    // Draw active punch
    if (punch.active) {
      ctx.save();
      ctx.fillStyle = '#4A90D9';
      ctx.strokeStyle = '#2a5080';
      ctx.lineWidth = 4;
      
      // Draw fist (rounded rectangle)
      const fistX = punch.x;
      const fistY = punch.y;
      const fistW = punch.width;
      const fistH = punch.height;
      const radius = 10;
      
      ctx.beginPath();
      ctx.moveTo(fistX + radius, fistY);
      ctx.lineTo(fistX + fistW - radius, fistY);
      ctx.quadraticCurveTo(fistX + fistW, fistY, fistX + fistW, fistY + radius);
      ctx.lineTo(fistX + fistW, fistY + fistH - radius);
      ctx.quadraticCurveTo(fistX + fistW, fistY + fistH, fistX + fistW - radius, fistY + fistH);
      ctx.lineTo(fistX + radius, fistY + fistH);
      ctx.quadraticCurveTo(fistX, fistY + fistH, fistX, fistY + fistH - radius);
      ctx.lineTo(fistX, fistY + radius);
      ctx.quadraticCurveTo(fistX, fistY, fistX + radius, fistY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      
      // Knuckle details
      ctx.fillStyle = '#3a7ec9';
      for (let i = 0; i < 3; i++) {
        const knuckleX = fistX + 15 + i * 20;
        ctx.beginPath();
        ctx.arc(knuckleX, fistY + fistH / 2, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      
      // Motion lines
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6;
      const lineStartX = punch.direction === 'left' ? fistX + fistW + 10 : fistX - 10;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(lineStartX, fistY + 10 + i * 10);
        ctx.lineTo(lineStartX + (punch.direction === 'left' ? 30 : -30), fistY + 10 + i * 10);
        ctx.stroke();
      }
      
      ctx.restore();
    }
  }

  private renderPhase3() {
    const ctx = this.ctx;
    const now = performance.now() / 1000;
    // the little slimeball
    for (const l of this.littles) {
      ctx.save();
      if (l.flash > 0) ctx.globalAlpha = 0.6;
      if (l.mode === 'roll' && l.onGround) {
        drawSlimeWheel(ctx, l.x + l.width / 2, this.GROUND_Y, l.width, l.spin, now, false, Math.sign(l.vx));
      } else {
        const sq = l.onGround ? 0.85 : 1.1;
        drawSloopy(ctx, l.x, l.y + l.height * (1 - 1 / sq) * 0.5, l.width, l.height / sq * (l.onGround ? 1 : 0.95),
          { t: now * 1.5, enraged: false, transforming: false, dying: false, windup: 0, look: Math.sign(l.vx) });
      }
      ctx.restore();
      // its health
      const w = 44, bx = l.x + l.width / 2 - w / 2, by = l.y - 12;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx - 1, by - 1, w + 2, 6);
      ctx.fillStyle = '#8fe04a'; ctx.fillRect(bx, by, w * Math.max(0, l.hp / l.maxHp), 4);
    }
    const a = this.boss.away;
    if (a.state === 'away' || a.state === 'warn') {
      // how long until he comes back down
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = 'bold 18px sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = '#1a0a24';
      const msg = a.state === 'warn' ? 'HE IS COMING DOWN!' : this.littles.length ? `Beat the little slimeball! ${Math.ceil(a.t)}` : 'Got it!';
      ctx.fillStyle = a.state === 'warn' ? '#ff6bd0' : '#d8ff9a';
      ctx.strokeText(msg, this.canvas.width / 2, 92); ctx.fillText(msg, this.canvas.width / 2, 92);
      // a drip hanging from the ceiling where he went
      ctx.restore();
    }
    if (a.state === 'warn') {
      // his shadow grows where he will land
      const k = 1 - a.t / this.WARN_TIME;
      const cx = a.targetX + this.boss.width / 2;
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.25 + k * 0.35})`;
      ctx.beginPath(); ctx.ellipse(cx, this.GROUND_Y + 2, this.boss.width * (0.3 + 0.35 * k), 10 * (0.5 + k * 0.5), 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255,107,208,${0.5 + 0.5 * Math.sin(now * 20)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, this.GROUND_Y + 2, this.boss.width * 0.65, 16, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (this.boss.dizzy > 0 && !this.boss.isJumping) {
      // dazed: stars round his head
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const ang = now * 4 + i * Math.PI / 2;
        const sx = this.boss.x + this.boss.width / 2 + Math.cos(ang) * this.boss.width * 0.45;
        const sy = this.boss.y - 6 + Math.sin(ang) * 10;
        ctx.fillStyle = '#ffe35a';
        this.drawStar(ctx, sx, sy, 5, 9, 4);
      }
      ctx.restore();
    }
  }

  private renderMiniGoopies() {
    const ctx = this.ctx;
    
    for (const mg of this.miniGoopies) {
      if (!mg.active) continue;
      
      ctx.save();
      
      if (mg.isExploding) {
        // Splat: squash flat with a wobble and melt into the floor
        const k = Math.min(1, 1 - mg.explosionTimer / 0.5);
        drawSquishSplat(ctx, mg.x + mg.width / 2, mg.y + mg.height / 2, this.GROUND_Y, mg.width * 0.42, k);
      } else {
        // Draw mini Goopy (bouncing around before exploding)
        const wobble = Math.sin(performance.now() * 0.02) * 3;
        const fuseFlash = mg.fuseTimer < 0.5 ? (Math.sin(performance.now() * 0.03) > 0 ? 1 : 0.5) : 1;
        
        ctx.globalAlpha = fuseFlash;
        
        drawSlimeBomb(ctx, mg.x + mg.width / 2 + wobble, mg.y + mg.height / 2, mg.width * 0.42, performance.now() / 1000, mg.fuseTimer < 0.6 ? 1 - mg.fuseTimer / 0.6 : 0);
        
        // Fuse warning glow when about to explode
        if (mg.fuseTimer < 0.6) {
          ctx.strokeStyle = '#FF4444';
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.5 + Math.sin(performance.now() * 0.02) * 0.3;
          ctx.beginPath();
          ctx.ellipse(
            mg.x + mg.width / 2 + wobble,
            mg.y + mg.height / 2,
            mg.width / 2 + 5,
            mg.height / 2 + 5,
            0, 0, Math.PI * 2
          );
          ctx.stroke();
        }
      }
      
      ctx.restore();
    }
  }

  private renderPlayer(player: Player, accentColor: string) {
    if (player.isDead) return;

    const ctx = this.ctx;

    // Invulnerability flicker
    if (player.isInvulnerable && Math.floor(performance.now() / 100) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    const img = this.images[`player${player.id}`];
    
    // Ducking squish effect, or flat as a pancake after he lands on you
    const flat = player.squashed > 0;
    const drawWidth = flat ? player.width * 1.8 : player.isDucking ? player.width * 1.2 : player.width;
    const drawHeight = flat ? player.height * 0.22 : player.isDucking ? player.height * 0.5 : player.height;
    const drawY = flat ? player.y + player.height * 0.78 : player.isDucking ? player.y + player.height * 0.5 : player.y;
    const drawX = (flat || player.isDucking) ? player.x - (drawWidth - player.width) / 2 : player.x;
    
    if (img) {
      ctx.save();
      if (player.direction === 'left') {
        ctx.translate(drawX + drawWidth, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, drawY, drawWidth, drawHeight);
      } else {
        ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight);
      }
      ctx.restore();
    } else {
      // Fallback rectangle
      ctx.fillStyle = accentColor;
      ctx.fillRect(drawX, drawY, drawWidth, drawHeight);
    }

    ctx.globalAlpha = 1;

    if (player.stuck > 0 || player.squashed > 0) {
      drawGooOnFeet(ctx, drawX, this.GROUND_Y, drawWidth, performance.now() / 1000);
      ctx.fillStyle = '#d8ff9a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(player.squashed > 0 ? 'SQUASHED!' : 'STUCK!', player.x + player.width / 2, player.y - 18);
    }

    // Player indicator
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`P${player.id}`, player.x + player.width / 2, player.y - 5);
  }

  private renderUI() {
    const ctx = this.ctx;

    // Boss health bar
    const barWidth = 400;
    const barHeight = 20;
    const barX = (this.canvas.width - barWidth) / 2;
    const barY = 20;

    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barWidth, barHeight);

    const healthPercent = Math.max(0, this.boss.health / this.boss.maxHealth);
    ctx.fillStyle = healthPercent > 0.3 ? '#7ad83a' : '#ff4444';
    ctx.fillRect(barX, barY, barWidth * healthPercent, barHeight);

    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barWidth, barHeight);

    ctx.fillStyle = 'white';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SLOOPY - Phase ${this.boss.phase}`, this.canvas.width / 2, barY + barHeight + 20);

    // Player 1 lives (left)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`P1: ${'❤️'.repeat(this.player1.lives)}${this.player1.isDead ? ' DEAD' : ''}`, 20, 30);

    // Player 2 lives (right)
    ctx.textAlign = 'right';
    ctx.fillStyle = '#00FFFF';
    ctx.fillText(`P2: ${'❤️'.repeat(this.player2.lives)}${this.player2.isDead ? ' DEAD' : ''}`, this.canvas.width - 20, 30);

    // Score
    ctx.textAlign = 'center';
    ctx.fillStyle = 'white';
    ctx.fillText(`Score: ${this.score}`, this.canvas.width / 2, this.canvas.height - 20);
  }

  getScore(): number {
    return this.score;
  }
}
