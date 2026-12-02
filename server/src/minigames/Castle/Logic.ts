import {
  ARCHER_AI, BOMBER_AI, STAGE_WAVES, hasAcc, RELIC, PACE, SKIP_CLASS, ADAPT, PERK_LINES_MAX, cardPrice, perkLines, BOSS_HP_PER_PLAYER, ELEMENT_SWAP_LEVEL_COST, BOSS_NAMES, BAG_SIZE, COMBO, ELEMENT_MAX_LEVEL, ENGINE, GOLD, MOUNTS, REPAIR, isMountId, enginePoint, isShopItem, parsePending, parseShop, weaponPrice, ELEMENTAL, ELITE_NAMES, LAST_STAND, SIDES, SIDE_NAMES, WEAPON_FX, WEAPONS, CASTLE, DRAGON, DROP_WEAPONS, ELEMENT_FX, ELITE, ELITE_AFFIXES, ENRAGE, HOOK,
  KEEP, MAP, MAX_TIER, MINOTAUR, MOAT, MONSTERS, MONSTER_HIT, PERK_IDS, PERK_MAX, PIT, PLAYER_HP, RAGE_DAMAGE, SHIELD_AI, SKILL,
  SLIME_KING, ULT, COLOSSUS,
  castleSpawn, castleStart, isBossWave, castleStairs, castleStep, castleTimeLimit, castleWave, castleWaveCount, createCastleWorld, eliteChance, formatPerks, inMoat,
  CLASSES, SHOP_EXTRAS, SHOP_WEAPONS, isElementId, isAccessoryId, LEGEND, KING, CROSS_SLASH, GATES_BEAM, GATES_SPEED, TIER_SPEED, LEAP_TIER, fistReach, BOSS_FX, PHASE_NAMES, bossPhase, ARMOR, GUARDS, GUARD_ARC, formatKit, isGuardId, maxHpFor, parseKit, shopOffers, GAUNTLET_FX, GATES_FX, FLYSWORD_FX, DRAGON_TRAP, kitPinned, TD_PRESSURE, swordsPerThrow, KATANA_FX, GREATSWORD_FX, GIANT_ORB, TAIJI_MILL, orbRingSize, giantOrbRadius, giantOrbSeconds, ELEMENT_IDS, SEAL_FX, SHURIKEN_FX, classesReady, waveTheme, nightSky, shuffleThemes, shuffleBosses, WOLF_PACK, WINCH, TERRAIN_NAMES, CASTLE_MAZE, sideOf, swimming, applyTerrain, mazeWaypoint, parseTerrain, shuffleTerrain, winchPoint, ELITE_FX, NAPE, TITAN, adaptiveHpMul, monsterDamageMul, ECHO, ECHO_TIER, GEM_FX, GEM_PRICE, AVATAR, hasAvatar, ULT_TIER, formatBagEntry, isGemId, upgradePrice, type GemId, MOUNT_MAX_LEVEL, MOUNT_SELL_FRAC, MOUNT_SLOTS, formatMounts, mountDamage, mountFlies, mountHpMax, mountLevelOf, mountSpeed, mountUpgradePrice, mountValue, ownedMounts, parseMountLevels, type MountId, gatePoint, isClassId, type ShopExtra,
  isBoss, isPerkId, isWeaponId, parsePerks, pitTileAt, rayBox, rollRarity, sideFrame, sidePoint, ultimatesFor, weaponStats,
  type Box, type EliteAffix, type GameAction, type MonsterKind, type PerkId, type StepFn, type WeaponId,
} from '@sp/shared';
import { CastleState, Coin, Monster, WeaponPickup } from '@sp/shared/schema';
import type { GamePlayer, MinigameContext, RoundOutcome, ServerMinigame } from '../framework/types.ts';
import { CastleHazards, type MoatPrey } from './Hazards.ts';
import { CastleElements } from './Elements.ts';
import { CastleClasses } from './Classes.ts';
import { CastleMounts } from './Mounts.ts';
import { CastleSpecials, type SpecialHost } from './Specials.ts';
import { CastleLords } from './Lords.ts';
import { ThienKiep } from './ThienKiep.ts';
import { CastleRelics } from './Relics.ts';

export interface MonsterBrain {
  m: Monster;
  /** Which gate (side) this monster attacks. */
  side: number;
  /** Lateral offset it lines up on at its gate (spreads the crowd). */
  lane: number;
  /** Inside the castle walls (came through a broken gate). */
  inside: boolean;
  hitReady: number;
  removeAt: number;
  stunUntil: number;
  confusedUntil: number;
  /** Ngọc Độc: poison stacks (each POISON dps) until poisonUntil. */
  poisonStacks?: number;
  poisonUntil?: number;
  poisonBy?: GamePlayer;
  /** Pháp Sư Hắc Ám's ward: damage it still absorbs. */
  ward?: number;
  /** Special monsters (Specials.ts): their own timers and state. */
  sp?: Record<string, number>;
  /** Tru Trăng: running away from (fearX, fearZ) until fearUntil. */
  fearUntil?: number;
  fearX?: number;
  fearZ?: number;
  wanderYaw: number;
  elite: EliteAffix | '';
  speedMul: number;
  // Dragon
  phase?: 'FLY' | 'LAND';
  phaseUntil?: number;
  angle?: number;
  breathAt?: number;
  breathYaw?: number;
  // Minotaur / Vua Slime
  bossPhase?: 'CHASE' | 'WIND' | 'CHARGE' | 'HOP';
  bossUntil?: number;
  chargeYaw?: number;
  hopFromX?: number;
  hopFromZ?: number;
  hopToX?: number;
  hopToZ?: number;
  splits?: number;
  hitIds?: Set<string>;
  // Cự Nhân: the slam it is winding up, when it may stomp next.
  slam?: { x: number; y: number; z: number; at: number };
  stompReady?: number;
  /** Dragon: next fireball, touched down this landing. */
  fireAt?: number;
  landed?: boolean;
  // Archer / bomber
  shootReady?: number;
  fuseAt?: number;
  // Card effects: Băng Giá slow / freeze stacks, Lửa Thiêu burning.
  frostStacks: number;
  frostUntil: number;
  frostMul: number;
  burnUntil: number;
  burnDps: number;
  burnBy?: GamePlayer;
  /** Thủ lĩnh (wave leader). */
  leader?: boolean;
  /** Bóng tối: takes extra damage until; the level that confused it. */
  vulnerableUntil?: number;
  /** When it came out (Quái thích nghi measures how fast monsters die). */
  bornAt?: number;
  darkLevel?: number;
}

interface DamageOpts {
  crit?: boolean;
  fromX?: number;
  fromZ?: number;
  magic?: boolean;
  ult?: boolean;
  /** A weapon hit: card effects (vampire, frost, burn, storm) apply. */
  weapon?: boolean;
  /** Crossbow bolts ignore shields and armour. */
  pierceArmor?: boolean;
  /** Explosion from Bùng Nổ (no chain explosions from these kills). */
  blast?: boolean;
}

/** Elements against monsters (Thủ Thành). */
const PVE = {
  thunderRadius: 3.5,
  thunderDamage: 5,
  thunderStun: 2,
  windRadius: 5,
  windPush: 4,
  windDamage: 2,
  swapRadius: 4,
  darkConfuse: 3.5,
  pillarDamage: 4,
  puddleSlow: 0.35,
  fireMul: 1.5,
} as const;

const DIE_SECONDS = 1.2;
/** Seconds of protection after getting back up. */
const REVIVE_INVULN = 3;
/** Thiên Đế floats this high (a gentle bob on top, see Specials). */
const THIEN_DE_HOVER = 1.5;
const DRAGON_CIRCLE = MAP.wallOut + 10.5;
/** A normal wave comes this many times (each lot once the last is cleared): twice the kills, same crowd. */
const WAVE_SURGES = 2;
/** Thiên Kiếp: every this many waves (while someone holds Pháp Tướng), starting with this many envoys. */
const KIEP_EVERY = 2;
const KIEP_FIRST = 2;
/** Breather before the next lot. */
const SURGE_PAUSE = 3;
/** A walker that has not moved a metre in this long is stuck (checked every STUCK_CHECK s). */
const STUCK_SECONDS = 20;
const STUCK_CHECK = 2;
/** Model heights (centre of a monster = y + height / 2 × scale). */
const HEIGHT: Record<MonsterKind, number> = {
  SLIME: 0.9, SKELETON: 1.6, BAT: 0.9, ARCHER: 1.6, SHIELD: 1.6, BOMBER: 0.9, DRAGON: 6, MINOTAUR: 4.5, SLIME_KING: 2.8, COLOSSUS: 9,
  WASP: 0.6, SKULL: 1, GHOST: 1.6, SPIDER: 1, SPIDERLING: 0.5, THROWER: 3.2, SHAMAN: 1.6, MOLE: 0.9, YETI: 3, TITAN_S: 3.5, TITAN_L: 7.5, WOLF: 1.15, WOLF_ALPHA: 1.7, THIEN_DE: 8.5,
  MIMIC: 2.2, MIMIC_SHOT: 2.2, MIMIC_L: 4.2, SPIDER_QUEEN: 3.2, WOLF_KING: 3.4, DARK_LORD: 4.2, THIEN_KIEP: 3.2,
};

interface Tornado {
  owner: GamePlayer;
  x: number;
  z: number;
  dx: number;
  dz: number;
  until: number;
  damage: number;
  hit: Set<number>;
  /** Phong Ấn Sư: the element this tornado carries ('' = none). */
  element: string;
}

interface Arrow {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  until: number;
}

/** How far (m) a player may walk from a weapon on the ground while deciding what to drop. */
const PENDING_REACH = 4;

/**
 * Thủ Thành ("bao vây 4 phía"): the castle stands in the middle with a gate on every side and a
 * keep at the heart; monsters pour in from four lairs, mostly from one or two sides per wave.
 * When a gate breaks they run for the keep — the castle falls with the keep. Players fight with
 * dropped weapons (aimed in 3D), elements, weapon cards and ultimates, climb the walls (stairs,
 * jump pads, double jump or the grappling hook) and revive each other. Ranked by points.
 */
export class Castle implements ServerMinigame {
  readonly id = 'CASTLE' as const;
  private readonly cw = createCastleWorld();
  readonly step: StepFn = castleStep(this.cw);
  readonly bounds = this.cw.world.bounds;
  timeLimit = castleTimeLimit(10);
  private ctx!: MinigameContext;
  private state!: CastleState;
  private hazards!: CastleHazards;
  private elements!: CastleElements;
  private classes!: CastleClasses;
  /** Thần Thoại echo attacks waiting to fire; true while one replays. */
  /** Repeats due: Thần Thoại's twin (side 0) and Vua Vũ Khí's copies (side −1 left, +1 right). */
  private readonly echoes: Array<{ id: string; at: number; yaw: number; pitch: number; mul: number; side: number }> = [];
  private echoMul: number = ECHO.mul;
  private echoing = false;
  /** Phi Kiếm: next sword of the fan / swords thrown; Phiên Thiên Ấn seals falling. */
  private readonly swordIndex = new Map<string, number>();
  private readonly swordCount = new Map<string, number>();
  /** Phi Tiêu Phân Ảnh: throws so far (Phong Ma / Ảnh Phân Thân every few), marks stuck in monsters, shadow ninjas. */
  private readonly shuriCount = new Map<string, number>();
  private readonly shuriMarks = new WeakMap<MonsterBrain, { n: number; until: number }>();
  private readonly ninjaClones = new Map<string, { p: GamePlayer; until: number; effects: import('@sp/shared/schema').ElementEffect[] }>();
  /** Just revived: nothing hurts until then. */
  private readonly invulnUntil = new Map<string, number>();
  /** Khiên: next block flash per player. */
  private readonly blockFx = new Map<string, number>();
  /** Bát Môn: gates open per player, punches toward the next, last punch time. */
  private readonly gates = new Map<string, { level: number; hits: number; last: number }>();
  /** Găng Nguyên Tố giant-orb spheres lingering on the field. */
  /** Vạn Tượng Thần Thủ: orbs thrown since the last Thái Cực, and the Thái Cực mills in the sky / on the ground. */
  private readonly ringThrown = new Map<string, number>();
  private readonly mills: Array<{ p: GamePlayer; x: number; z: number; landAt: number; endAt: number; nextGrind: number; landed: boolean; base: number; roll: () => { dmg: number; crit: boolean }; trapped: Set<MonsterBrain> }> = [];
  private readonly spheres: Array<{ p: GamePlayer; x: number; y: number; z: number; r: number; until: number; next: number; el: string; dmg: number; base: number }> = [];
  /** Truyền thuyết state: swing / shot counters, minigun heat or laser focus, icy patches, seal rings. */
  private readonly legendCount = new Map<string, number>();
  /** Bát Môn: players mid-leap (double jump at LEAP_TIER and up). */
  private readonly leaping = new Set<string>();
  /** Lượt of the current wave already sent beyond the first (see WAVE_SURGES). */
  private surge = 0;
  /** Mid bosses in the order this match meets them. */
  private bossOrder: MonsterKind[] = [];
  /** The boss of the current wave (null on a normal wave). */
  private waveBoss: MonsterKind | null = null;
  /** Sân thử Thủ Thành: on; a wave was asked for; players who cannot be hurt. */
  private sandbox = false;
  private sandboxGo = false;
  private readonly god = new Set<string>();
  /** Quái kẹt: where each walker was and since when (see unstick). */
  private readonly stuckAt = new WeakMap<MonsterBrain, { x: number; z: number; since: number }>();
  private stuckCheckAt = 0;
  /** separate(): scratch arrays. */
  private sepX = new Float64Array(64);
  private sepZ = new Float64Array(64);
  private sepR = new Float64Array(64);
  private readonly heat = new Map<string, { start: number; last: number }>();
  private readonly iceFields: Array<{ x: number; z: number; until: number }> = [];
  private readonly sealRings: Array<{ p: GamePlayer; x: number; z: number; r: number; dmg: number; until: number }> = [];
  /** Hỏa Long's volcano traps burning people. */
  private readonly traps: Array<{ p: GamePlayer; until: number; next: number }> = [];
  private readonly trapReady = new Map<string, number>();
  /** Falling from the sky, landing at `at`: Tử môn's giant fist, Vạn Kiếm Quy Tông's giant sword. */
  private readonly skyDrops: Array<{ p: GamePlayer; x: number; z: number; fromX: number; fromZ: number; radius: number; mul: number; knock: number; roll: () => { dmg: number; crit: boolean }; at: number }> = [];
  private readonly seals: Array<{ p: GamePlayer; x: number; y: number; z: number; radius: number; dmg: number; crit: boolean; at: number }> = [];
  /** This match's order of wave themes; Đêm Xác Sống on now. */
  private themeOrder: number[] = [];
  private undeadWave = false;
  private sharkWave = false;
  /** Địa hình: solid terrain boxes (monsters collide), winch pull time, when a raised bridge drops. */
  private terrainSolid: Box[] = [];
  /** Blocks that stop shots (walls, towers, keep, terrain; not stair steps). */
  private solids: Box[] = [];
  private readonly winchHeld: number[] = [0, 0, 0, 0];
  private readonly bridgeDown: number[] = [0, 0, 0, 0];
  /** Phản đòn: next time thorns may hurt each player. */
  private readonly thornsAt = new Map<string, number>();
  private mountSkills!: CastleMounts;
  private specials!: CastleSpecials;
  /** Đồ boss: cống hiến, the loot draft, boss weapons / shields / phụ kiện, allies. */
  private relics!: CastleRelics;
  /** Nhện Chúa, Lang Vương, Hắc Ám Pháp Vương. */
  private lords!: CastleLords;
  private brains: MonsterBrain[] = [];
  private pending: Array<{ at: number; kind: MonsterKind; hpMul: number; side: number }> = [];
  private waves = 10;
  private mode: 'BREAK' | 'WAVE' = 'BREAK';
  private cleared = false;
  private nextId = 1;
  private bossKills = 0;
  private elapsed = 0;
  private readonly storm = new Map<string, number>();
  private leaderAt = 0;
  private readonly engineReady = [0, 0, 0, 0];
  private readonly shells: Array<{ x: number; z: number; at: number; by: GamePlayer }> = [];
  private readonly coinExpire = new Map<number, number>();
  private readonly mountReady = new Map<string, number>();
  private readonly lastMount = new Map<string, string>();
  /** Health left on mounts not ridden right now ("playerId:MOUNT"). */
  private readonly mountHpLeft = new Map<string, number>();
  private leaderWave = { side: 0, hpMul: 1 };
  private readonly tornadoes: Tornado[] = [];
  private readonly arrows: Arrow[] = [];
  private readonly swings = new Map<string, number>();
  /** The aim of the attack being resolved (Cự Nhân nape shots). */
  private aim: { id: string; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number } | null = null;
  /** Players clinging to a giant's back (hooked on). */
  private readonly clings = new Map<string, { b: MonsterBrain; until: number }>();
  /** Tháp Pháo ballistas. */
  private readonly turrets: Array<{ owner: GamePlayer; x: number; y: number; z: number; until: number; next: number; e: import('@sp/shared/schema').ElementEffect | null }> = [];
  /** Dragon fireballs on their way down. */
  private readonly fireballs: Array<{ x: number; y: number; z: number; at: number; gate?: number }> = [];
  private readonly attackReady = new Map<string, number>();
  private readonly hookReady = new Map<string, number>();
  private readonly swapReady = new Map<string, number>();
  /** "playerId:pickupId" a player said no to (or walked away from) — not asked again. */
  private readonly declined = new Set<string>();
  private readonly points = new Map<string, number>();
  private readonly kills = new Map<string, number>();
  private readonly pickupExpire = new Map<number, number>();
  private readonly hurtAt = new Map<string, number>();
  private readonly downAt = new Map<string, number>();
  private readonly downs = new Map<string, number>();
  private readonly regen = new Map<string, number>();
  /** Element field read each tick (Đất, Nước, Phân thân). */
  private pillars: Array<{ x: number; z: number }> = [];
  private puddles: Array<{ x: number; z: number }> = [];
  private clones: Array<{ x: number; z: number }> = [];
  private readonly seenPillars = new Set<number>();
  /** Ledges the hook can grab (everything standing above the ground). */
  private ledges: Box[];

  constructor() {
    this.ledges = this.cw.world.boxes.filter((b) => b.top > 0.5 && b.bottom === undefined);
  }

  initialize(ctx: MinigameContext): void {
    this.ctx = ctx;
    this.state = new CastleState();
    for (let i = 0; i < 4; i++) this.state.gates.push(CASTLE.gateHp);
    this.state.gateMax = CASTLE.gateHp;
    this.state.keep = CASTLE.keepHp;
    this.state.keepMax = CASTLE.keepHp;
    this.waves = castleWaveCount(ctx.match.castleWaves);
    this.themeOrder = shuffleThemes(ctx.rng);
    // Which mid boss comes when: shuffled per match.
    this.bossOrder = shuffleBosses(ctx.rng);
    // Địa hình: Mê Cung, Bãi Parkour and Cầu Kéo on three random sides.
    const terrain = shuffleTerrain(ctx.rng);
    applyTerrain(this.cw, terrain);
    this.state.terrain = terrain;
    this.state.bridges = '0000';
    this.ledges = this.cw.world.boxes.filter((b) => b.top > 0.5 && b.bottom === undefined);
    this.terrainSolid = this.cw.terrainBoxes.filter((b) => b.top > 0.5);
    // What stops shots: walls, towers, the keep, terrain — not the thin stair steps.
    const steps = new Set(castleStairs().map((b) => `${b.minX},${b.minZ},${b.top}`));
    this.solids = this.ledges.filter((b) => !steps.has(`${b.minX},${b.minZ},${b.top}`));
    const names = parseTerrain(terrain).map((tr, i) => (tr ? `${SIDE_NAMES[SIDES[i]!]}: ${TERRAIN_NAMES[tr]}` : '')).filter((x) => x !== '');
    this.banner(`🗺 ${names.join(' · ')}`, 0, 6);
    this.timeLimit = castleTimeLimit(this.waves);
    // Sân thử Thủ Thành: no clock, no waves until asked for, nothing can be lost.
    this.sandbox = ctx.match.castleSandbox === true;
    if (this.sandbox) {
      this.waves = 20;
      this.timeLimit = 24 * 3600;
      this.state.breakUntil = 0;
    }
    this.state.waves = this.waves;
    this.state.wave = 0;
    this.state.breakUntil = CASTLE.prepSeconds;
    this.state.sides = '';
    this.hazards = new CastleHazards(this.state, this.cw, ctx.rng);
    this.elements = new CastleElements({
      ctx,
      alive: () => this.alive(),
      radius: (b) => this.radius(b as MonsterBrain),
      centerY: (b) => this.centerY(b as MonsterBrain),
      damage: (b, amount, by, t, opts) => this.damage(b as MonsterBrain, amount, by, t, opts ?? {}),
      floorAt: (x, z, below) => this.floorAt(x, z, below),
      weaponOf: (pl) => {
        const w = weaponStats(isWeaponId(pl.state.weapon) ? pl.state.weapon : 'FIST', pl.state.weaponTier, parsePerks(pl.state.perks));
        return { damage: w.damage, range: w.range, ranged: w.ranged, cooldown: w.cooldown };
      },
      wave: () => Math.max(1, this.state.wave),
      healGate: (x, z, frac, by) => this.healGate(x, z, frac, by),
    });
    this.classes = new CastleClasses({
      ctx,
      alive: () => this.alive(),
      radius: (b) => this.radius(b as MonsterBrain),
      centerY: (b) => this.centerY(b as MonsterBrain),
      damage: (b, amount, by, t, opts) => this.damage(b as MonsterBrain, amount, by, t, { ...opts, magic: true }),
      floorAt: (x, z, below) => this.floorAt(x, z, below),
      weaponDamage: (pl) => weaponStats(isWeaponId(pl.state.weapon) ? pl.state.weapon : 'FIST', pl.state.weaponTier, parsePerks(pl.state.perks)).damage,
      castElement: (pl, x, z, t, level) => {
        if (pl.state.element === '') return;
        const old = pl.state.elementLevel;
        pl.state.elementLevel = level;
        this.elements.cast(pl.state.element, pl, x, z, t, x, z);
        pl.state.elementLevel = old;
      },
      addZone: (kind, owner, x, z, r, seconds, level, orbit) => this.elements.addZone(kind, owner, x, z, r, seconds, level, orbit, this.elapsed),
      addTornado: (owner, x, z, dx, dz, damage, element) => this.addTornado(owner, x, z, dx, dz, damage, element),
      dash: (pl, x, y, z, seconds, t) => {
        pl.state.hookX = x;
        pl.state.hookY = y;
        pl.state.hookZ = z;
        pl.state.hookUntil = t + seconds;
      },
      revive: (pl, t) => {
        this.standUp(pl, PLAYER_HP.reviveHp, t);
        this.ctx.tryRescue?.(pl.id);
      },
      repairNearestGate: (x, z, frac) => {
        let best = 0;
        let bestD = Infinity;
        for (let i = 0; i < 4; i++) {
          const g = gatePoint(i, MAP.wallOut);
          const d = Math.hypot(g.x - x, g.z - z);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        const gates = this.state.gates;
        if ((gates[best] ?? 0) > 0) gates[best] = Math.min(this.state.gateMax, (gates[best] ?? 0) + this.state.gateMax * frac);
        const g = gatePoint(best, MAP.wallOut);
        this.ctx.flash?.('REPAIR', '', g.x, g.z);
      },
      dropGold: (x, z, value, t) => this.dropGold(x, z, value, t),
    });
    const specialHost: SpecialHost = {
      ctx,
      state: this.state,
      alive: () => this.alive(),
      radius: (b) => this.radius(b),
      centerY: (b) => this.centerY(b),
      speed: (b) => this.speed(b),
      slowAt: (b) => this.slowAt(b),
      moveToward: (m, x, z, speed, dt) => this.moveToward(m, x, z, speed, dt),
      objective: (b) => this.objective(b),
      siege: (b, dps, dt, t) => this.siege(b, dps, dt, t),
      contact: (b, p, t) => this.contact(b, p, t),
      walker: (b, players, dt, t) => this.walker(b, players, dt, t),
      hurt: (p, amount, fx, fz, t, speed, stun) => this.hurt(p, amount, fx, fz, t, speed, stun),
      breakGate: (side, amount) => this.breakGate(side, amount),
      spawn: (kind, t, hpMul, side, at) => this.spawn(kind, t, hpMul, side, at),
      los: (ax, ay, az, bx, by, bz) => this.los(ax, ay, az, bx, by, bz),
      immune: (p) => this.immune(p),
      webProof: (p) => this.relics.webProof(p),
      banner: (text, t, seconds) => this.banner(text, t, seconds),
    };
    this.specials = new CastleSpecials(specialHost);
    this.lords = new CastleLords({ ...specialHost, schedule: (at, run) => this.specials.schedule(at, run) });
    this.kiep = new ThienKiep({ ...specialHost, schedule: (at, run) => this.specials.schedule(at, run) });
    this.relics = new CastleRelics({
      ctx,
      state: this.state,
      alive: () => this.alive(),
      radius: (b) => this.radius(b),
      centerY: (b) => this.centerY(b),
      damage: (b, amount, by, t, opts) => this.damage(b, amount, by, t, opts ?? {}),
      schedule: (at, run) => this.specials.schedule(at, run),
      giveWeapon: (p, weapon, tier) => this.giveRelicWeapon(p, weapon, tier),
      energyLine: (p, yaw, len, width, dmg, knock, t) => this.energyLine(p, yaw, len, width, dmg, knock, t),
      dash: (p, x, y, z, seconds, t) => {
        p.state.hookX = x;
        p.state.hookY = y;
        p.state.hookZ = z;
        p.state.hookUntil = t + seconds;
      },
      weaponDamage: (p) => weaponStats(isWeaponId(p.state.weapon) ? p.state.weapon : 'FIST', p.state.weaponTier, parsePerks(p.state.perks)).damage,
      banner: (text, t, seconds) => this.banner(text, t, seconds),
    });
    this.mountSkills = new CastleMounts({
      ctx,
      alive: () => this.alive(),
      radius: (b) => this.radius(b as MonsterBrain),
      centerY: (b) => this.centerY(b as MonsterBrain),
      damage: (b, amount, by, t, opts) => this.damage(b as MonsterBrain, amount, by, t, { ...opts, magic: true }),
      weaponDamage: (pl) => weaponStats(isWeaponId(pl.state.weapon) ? pl.state.weapon : 'FIST', pl.state.weaponTier, parsePerks(pl.state.perks)).damage,
      dash: (pl, x, y, z, seconds, t) => {
        pl.state.hookX = x;
        pl.state.hookY = y;
        pl.state.hookZ = z;
        pl.state.hookUntil = t + seconds;
      },
    });
    ctx.match.castle = this.state;
    for (const p of ctx.players) {
      // Everyone starts on top of the keep, looking out over the castle.
      const s = castleStart(p.state.slot);
      p.sim.reset(s.x, s.z, s.yaw);
      p.sim.state.y = s.y;
      this.resetPlayer(p);
      p.state.score = 0;
      this.points.set(p.id, 0);
      // Dev aid (screenshots, testing): SP_START_GOLD gives everyone that much gold to begin with.
      p.state.gold = Number(process.env.SP_START_GOLD) || CASTLE.startGold;
      if (ctx.match.castleSandbox) {
        p.state.gold = 60000;
        this.god.add(p.id);
      }
      this.stockShop(p);
    }
  }

  start(): void {}

  handlePlayerInput(_playerId: string, _action: GameAction): void {
    // Movement + ATTACK / HOOK messages.
  }

  // --- attacks -------------------------------------------------------------------------------

  handleAttack(id: string, t: number, aimYaw?: number, aimPitch?: number): void {
    const before = this.attackReady.get(id);
    const who = this.player(id);
    if (who) {
      const ws = who.sim.state;
      const ay = aimYaw !== undefined && Number.isFinite(aimYaw) ? aimYaw : ws.yaw;
      const ap = Math.max(-1.2, Math.min(1.4, aimPitch !== undefined && Number.isFinite(aimPitch) ? aimPitch : 0));
      this.aim = { id, ox: ws.x, oy: ws.y + 1, oz: ws.z, dx: Math.sin(ay) * Math.cos(ap), dy: Math.sin(ap), dz: Math.cos(ay) * Math.cos(ap) };
    }
    this.attackNow(id, t, aimYaw, aimPitch);
    this.aim = null;
    const p = this.player(id);
    if (!p || this.attackReady.get(id) === before || this.engineAt(p) >= 0) return;
    const s = p.sim.state;
    const yaw = aimYaw !== undefined && Number.isFinite(aimYaw) ? aimYaw : s.yaw;
    const pitch = Math.max(-1.2, Math.min(1.4, aimPitch !== undefined && Number.isFinite(aimPitch) ? aimPitch : 0));
    const weapon: WeaponId = isWeaponId(p.state.weapon) ? p.state.weapon : 'FIST';
    this.classes.onAttack(p, yaw, pitch, WEAPONS[weapon].ranged, t);
    // Thần Thoại: the weapon's ghost twin repeats the attack a moment later.
    if (!this.echoing && p.state.weaponTier >= ECHO_TIER && weapon !== 'FIST') this.echoes.push({ id, at: t + ECHO.delay, yaw, pitch, mul: ECHO.mul, side: 0 });
    // Vua Vũ Khí: the floating copies strike too — the left one first, then the right one.
    const king = parsePerks(p.state.perks).KING ?? 0;
    if (!this.echoing && king > 0) {
      const mul = king >= PERK_MAX ? KING.mulMax : KING.mul;
      this.echoes.push({ id, at: t + KING.delay, yaw, pitch, mul, side: -1 });
      if (king >= 2) this.echoes.push({ id, at: t + KING.delay * 2, yaw, pitch, mul, side: 1 });
    }
    // Pháp Tướng: the giant double repeats it in giant size.
    if (!this.echoing && hasAvatar(p.state.weaponTier, parseKit(p.state.kit).armor, parseKit(p.state.kit).lost) && weapon !== 'FIST') this.avatarStrike(p, weapon, yaw, pitch, t);
  }

  /** Thần Thoại echoes due now: replay the attack (ECHO.mul damage), without touching the cooldown. */
  private updateEchoes(t: number): void {
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const e = this.echoes[i]!;
      if (t < e.at) continue;
      this.echoes.splice(i, 1);
      const p = this.player(e.id);
      if (!p || (e.side === 0 && p.state.weaponTier < ECHO_TIER)) continue;
      const ready = this.attackReady.get(e.id);
      const rage = p.state.rage;
      this.attackReady.set(e.id, 0);
      p.state.rage = 0; // the twin never fires the ultimate
      this.echoing = true;
      this.echoMul = e.mul;
      const ws = p.sim.state;
      // A copy strikes from beside you (left / right of where you aim).
      const ox = e.side * -Math.cos(e.yaw) * KING.offset;
      const oz = e.side * Math.sin(e.yaw) * KING.offset;
      if (e.side === 0) this.ctx.flash?.('ECHO', p.id, ws.x, ws.z, ws.x + Math.sin(e.yaw), ws.z + Math.cos(e.yaw), ws.y, p.state.weaponTier);
      else this.ctx.flash?.('KING', p.id, ws.x + ox, ws.z + oz, ws.x + ox + Math.sin(e.yaw), ws.z + oz + Math.cos(e.yaw), ws.y, e.side);
      ws.x += ox;
      ws.z += oz;
      this.handleAttack(e.id, t, e.yaw, e.pitch);
      ws.x -= ox;
      ws.z -= oz;
      this.echoing = false;
      p.state.rage = Math.max(p.state.rage, rage);
      if (ready !== undefined) this.attackReady.set(e.id, ready);
      else this.attackReady.delete(e.id);
    }
  }

  /** Pháp Tướng's giant strike: a wide arc (melee) or a long piercing line (ranged). */
  private avatarStrike(p: GamePlayer, weapon: WeaponId, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const w = weaponStats(weapon, p.state.weaponTier, parsePerks(p.state.perks));
    w.damage *= AVATAR.heavy; // Pháp Tướng hits heavier (and slower: see handleAttack)
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const ranged = WEAPONS[weapon].ranged;
    const dmg = w.damage * AVATAR.mul * this.classes.damageMul(p, t);
    const hitOne = (b: MonsterBrain): void => {
      // The giant reaches a titan's nape easily.
      const giant = NAPE[b.m.kind as MonsterKind] ? AVATAR.napeMul : 1;
      this.damage(b, dmg * giant, p, t, { magic: true });
    };
    if (ranged) {
      const cp = Math.cos(pitch);
      const len = Math.min(AVATAR.lineLen, w.range * 1.2);
      this.ctx.flash?.('AVATAR_STRIKE', p.id, s.x, s.z, s.x + fx * cp * len, s.z + fz * cp * len, 1, len);
      for (const b of this.alive()) {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const along = dx * fx + dz * fz;
        if (along < 0 || along > len + this.radius(b) || Math.abs(dx * fz - dz * fx) > AVATAR.lineWidth + this.radius(b)) continue;
        hitOne(b);
      }
      return;
    }
    this.ctx.flash?.('AVATAR_STRIKE', p.id, s.x, s.z, s.x + fx * AVATAR.arcRadius, s.z + fz * AVATAR.arcRadius, 0, AVATAR.arcRadius);
    for (const b of this.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > AVATAR.arcRadius + this.radius(b)) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
      if (d > this.radius(b) && ang > AVATAR.arcHalf) continue;
      hitOne(b);
    }
  }

  /** Khảm Ngọc: put gem `g` into the weapon in hand (replaces its old gem). */
  private setGem(p: GamePlayer, g: string, pay: (price: number) => boolean): void {
    const st = p.state;
    if (!isGemId(g) || !isWeaponId(st.weapon) || st.weapon === 'FIST') return;
    const bag = parseShop(st.bag).filter((b) => b !== null);
    const entry = bag.find((b) => b.weapon === st.weapon);
    if (!entry || entry.gem === g || !pay(GEM_PRICE)) return;
    entry.gem = g;
    st.bag = bag.map(formatBagEntry).join(',');
  }

  private heldGem(p: GamePlayer): GemId | '' {
    return parseShop(p.state.bag).find((b) => b?.weapon === p.state.weapon)?.gem ?? '';
  }

  /** A weapon hit with a gem set in: burn / chill / chain lightning / poison. */
  private gemHit(b: MonsterBrain, by: GamePlayer, dealt: number, t: number): void {
    const gem = this.heldGem(by);
    if (!gem || b.m.state === 'DIE') return;
    switch (gem) {
      case 'FIRE':
        b.burnUntil = t + GEM_FX.burnSeconds;
        b.burnDps = Math.max(b.burnDps, GEM_FX.burnDps + dealt * 0.15);
        b.burnBy = by;
        break;
      case 'ICE':
        b.frostMul = Math.min(b.frostMul || 1, GEM_FX.chill);
        b.frostUntil = t + 2;
        b.frostStacks++;
        if (b.frostStacks >= ELEMENTAL.freezeStacks + 1) {
          b.frostStacks = 0;
          b.stunUntil = Math.max(b.stunUntil, t + ELEMENTAL.freezeSeconds * (isBoss(b.m.kind) ? 0.3 : 1));
        }
        break;
      case 'VOLT': {
        let from = b;
        const hit = new Set([b]);
        for (let k = 0; k < GEM_FX.voltTargets; k++) {
          let next: MonsterBrain | null = null;
          let best: number = GEM_FX.voltRange;
          for (const o of this.alive()) {
            if (hit.has(o)) continue;
            const d = Math.hypot(o.m.x - from.m.x, o.m.z - from.m.z);
            if (d < best) {
              best = d;
              next = o;
            }
          }
          if (!next) break;
          hit.add(next);
          this.ctx.flash?.('ZAP', by.id, from.m.x, from.m.z, next.m.x, next.m.z, this.centerY(from), this.centerY(next));
          this.damage(next, Math.max(1, dealt * GEM_FX.voltMul), by, t, { magic: true });
          from = next;
        }
        break;
      }
      case 'POISON':
        b.poisonStacks = Math.min(GEM_FX.poisonMax, (b.poisonStacks ?? 0) + 1);
        b.poisonUntil = t + GEM_FX.poisonSeconds;
        b.poisonBy = by;
        break;
    }
  }

  /** The highest walkable surface under (x, z) that is not above `below` (+ a step). */
  private floorAt(x: number, z: number, below: number): number {
    let y = 0;
    for (const b of this.cw.world.boxes) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (b.top > below + 0.4 || b.top <= y) continue;
      y = b.top;
    }
    return y;
  }

  /** Bots: use the class skill when it is ready. */
  botSkill(id: string, yaw: number, pitch: number): void {
    this.handleSkill(id, this.elapsed, yaw, pitch);
  }

  /** R: the Thức Tỉnh class skill. */
  handleSkill(id: string, t: number, aimYaw: number, aimPitch: number): void {
    const p = this.player(id);
    if (!p || p.state.roundState !== 'ACTIVE' || p.state.downed || t < p.state.stunUntil) return;
    if (swimming(p.sim.state.x, p.sim.state.y, p.sim.state.z, this.cw.bridgeUp)) return;
    const pitch = Math.max(-1.2, Math.min(1.4, Number.isFinite(aimPitch) ? aimPitch : 0));
    this.classes.skill(p, Number.isFinite(aimYaw) ? aimYaw : p.sim.state.yaw, pitch, t);
  }

  private attackNow(id: string, t: number, aimYaw?: number, aimPitch?: number): void {
    const p = this.player(id);
    if (!p || p.state.roundState !== 'ACTIVE' || p.state.downed || t < (this.attackReady.get(id) ?? 0)) return;
    // Swimming in the moat: hands busy.
    if (swimming(p.sim.state.x, p.sim.state.y, p.sim.state.z, this.cw.bridgeUp)) return;
    const weapon: WeaponId = isWeaponId(p.state.weapon) ? p.state.weapon : 'FIST';
    const perks = parsePerks(p.state.perks);
    const w = weaponStats(weapon, p.state.weaponTier, perks);
    // Pháp Tướng: slower, much heavier blows (you feel the giant's weight).
    if (weapon !== 'FIST' && hasAvatar(p.state.weaponTier, parseKit(p.state.kit).armor, parseKit(p.state.kit).lost)) {
      w.cooldown *= AVATAR.slow;
      w.damage *= AVATAR.heavy;
    }
    w.crit += this.classes.critBonus(p);
    if (this.classes.pierces(p)) w.pierce = true;
    w.cooldown *= this.relics.cooldownMul(p, t);
    if (kitPinned(p.state.kit)) w.cooldown *= TD_PRESSURE.attack; // Thiên Đế áp chế
    this.attackReady.set(id, t + w.cooldown);
    if (this.echoing) w.damage *= this.echoMul;
    const ults = ultimatesFor(perks, weapon, p.state.weaponTier);
    if (p.state.rage >= 1 && ults.length > 0) {
      p.state.rage = 0;
      for (const u of ults) this.ultimate(u, p, w.power, t);
    }
    const s = p.sim.state;
    const yaw = aimYaw !== undefined && Number.isFinite(aimYaw) ? aimYaw : s.yaw;
    const pitch = Math.max(-1.2, Math.min(1.4, aimPitch !== undefined && Number.isFinite(aimPitch) ? aimPitch : 0));
    // Manning a wall catapult: the click fires a boulder instead.
    const engine = this.engineAt(p);
    if (engine >= 0) {
      this.attackReady.set(id, t + 0.3);
      this.fireEngine(engine, p, yaw, pitch, t);
      return;
    }
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const fire = (t < p.state.hasteUntil ? PVE.fireMul : 1) * (this.state.lastStand ? LAST_STAND.damageMul : 1) * this.classes.damageMul(p, t);
    const roll = (): { dmg: number; crit: boolean } => {
      const crit = this.ctx.rng() < w.crit;
      return { dmg: (crit ? w.damage * 2 : w.damage) * fire, crit };
    };
    const eyeY = s.y + 1.0;
    const special = WEAPONS[weapon].special;
    if (special === 'SPRAY' || special === 'FLAME' || special === 'FROST' || special === 'BEAM') {
      this.gunSpecial(p, special, w, roll, yaw, pitch, t);
      return;
    }
    if (special === 'ELEMORB') {
      this.elementOrbs(p, w, roll, yaw, pitch, t);
      return;
    }
    if (special === 'KATANA' || special === 'GREATSWORD') {
      this.bladeWeapon(p, special, w, roll, yaw, t);
      return;
    }
    if (special === 'GATES') {
      this.eightGates(p, w, roll, yaw, pitch, t);
      return;
    }
    if (special === 'FLYSWORD' || special === 'SEAL' || special === 'SHURIKEN') {
      this.mysticWeapon(p, special, w, roll, yaw, pitch, t);
      return;
    }
    if (special === 'SPREAD' || special === 'ORB' || special === 'SMASH') {
      this.specialAttack(p, special, w, roll, yaw, pitch, t);
      return;
    }
    if (w.ranged) {
      // A 3D ray: aim up to hit the dragon in the sky.
      const cp = Math.cos(pitch);
      const dx = fx * cp;
      const dy = Math.sin(pitch);
      const dz = fz * cp;
      const hits: Array<{ b: MonsterBrain; along: number }> = [];
      // Walls stop shots (both ways).
      const wall = this.wallT(s.x, eyeY, s.z, dx, dy, dz, w.range);
      for (const b of this.alive()) {
        const ox = b.m.x - s.x;
        const oy = this.aimY(b, s.x, eyeY, s.z, dx, dy, dz) - eyeY;
        const oz = b.m.z - s.z;
        const along = ox * dx + oy * dy + oz * dz;
        if (along < 0 || along > wall) continue;
        if (Math.hypot(ox - dx * along, oy - dy * along, oz - dz * along) > this.radius(b) + 0.45) continue;
        hits.push({ b, along });
      }
      hits.sort((a, b) => a.along - b.along);
      const legend = p.state.weaponTier >= ULT_TIER;
      // Đạn Nổ Xuyên Giáp: the sniper round goes through everything at Truyền thuyết.
      const struck = w.pierce || (legend && weapon === 'CROSSBOW') ? hits : hits.slice(0, special === 'ARMOR' ? WEAPON_FX.boltPierce : 1);
      const reach = w.pierce || struck.length === 0 || (legend && weapon === 'CROSSBOW') ? wall : struck[0]!.along;
      this.ctx.flash?.('SHOT', id, s.x, s.z, s.x + dx * reach, s.z + dz * reach, eyeY, eyeY + dy * reach);
      for (const h of struck) {
        const r = roll();
        this.damage(h.b, r.dmg, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: true, pierceArmor: special === 'ARMOR' });
      }
      this.relics.onShot(p, weapon, struck[0]?.b ?? null, { x: s.x + dx * reach, y: eyeY + dy * reach, z: s.z + dz * reach }, w.damage * fire, t);
      const bounces = perks.BOUNCE ?? 0;
      if (bounces > 0 && struck[0]) this.bounce(struck[0].b, bounces, w.damage * SKILL.bounceDamage * fire, p, t);
      if (legend) this.rangedLegend(p, weapon, w.damage * fire, struck[0]?.b ?? null, { x: s.x + dx * reach, y: eyeY + dy * reach, z: s.z + dz * reach }, t);
      return;
    }
    this.ctx.flash?.('SLASH', id, s.x, s.z, s.x + fx * w.range, s.z + fz * w.range);
    const reachable = (b: MonsterBrain) =>
      NAPE[b.m.kind as MonsterKind] && b.m.kind !== 'TITAN_S'
        ? s.y + 0.9 >= b.m.y - 1 && s.y + 0.9 <= b.m.y + NAPE[b.m.kind as MonsterKind]!.height + 1
        : Math.abs(this.centerY(b) - (s.y + 0.9)) <= 1.6 + this.radius(b) * 0.5;
    const meleeOk = (b: MonsterBrain) => reachable(b) && this.los(s.x, s.y + 0.9, s.z, b.m.x, Math.min(this.centerY(b), s.y + 1.5), b.m.z);
    const hitNow = new Set<MonsterBrain>();
    const meleeHits: MonsterBrain[] = [];
    const pierce = perks.PIERCE ?? 0;
    if (pierce > 0) {
      const len = w.range * (1 + SKILL.pierceReach * pierce);
      this.ctx.flash?.('THRUST', id, s.x, s.z, s.x + fx * len, s.z + fz * len, eyeY - 0.2, eyeY - 0.2);
      for (const b of this.alive()) {
        if (!meleeOk(b)) continue;
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const along = dx * fx + dz * fz;
        if (along < 0 || along > len + this.radius(b)) continue;
        if (Math.abs(dx * fz - dz * fx) > SKILL.pierceWidth + this.radius(b)) continue;
        hitNow.add(b);
        const r = roll();
        this.damage(b, r.dmg * (1 + SKILL.pierceDamage * pierce + (pierce >= PERK_MAX ? 0.3 : 0)), p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: true });
      }
    }
    const tornado = perks.TORNADO ?? 0;
    if (tornado > 0) {
      const n = (this.swings.get(id) ?? 0) + 1;
      this.swings.set(id, n);
      if (n % Math.max(1, 4 - tornado) === 0) {
        const len = SKILL.tornadoSpeed * SKILL.tornadoSeconds;
        this.addTornado(p, s.x, s.z, fx, fz, w.damage * SKILL.tornadoDamage * (1 + tornado * 0.25), p.state.heroClass === 'SEALER' ? p.state.element : '');
      }
    }
    for (const b of this.alive()) {
      if (hitNow.has(b) || !meleeOk(b)) continue;
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > w.range + this.radius(b)) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
      if (d > this.radius(b) && ang > w.arc) continue;
      const r = roll();
      this.damage(b, r.dmg, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: true });
      meleeHits.push(b);
      if (!isBoss(b.m.kind) && d > 0.01) {
        b.m.x += (dx / d) * 0.8;
        b.m.z += (dz / d) * 0.8;
      }
    }
    this.relics.onMelee(p, weapon, meleeHits, yaw, w.damage * fire, t);
    // Truyền thuyết: Kiếm Khí (sword) / Lốc Rìu (axe).
    if (p.state.weaponTier >= ULT_TIER) {
      if (weapon === 'SWORD') {
        const reach = this.energyLine(p, yaw, LEGEND.swordWave, 1.3, w.damage * LEGEND.swordWaveMul, 0.8, t);
        this.ctx.flash?.('ESLASH', id, s.x, s.z, s.x + fx * reach, s.z + fz * reach, -1, 1.6);
      } else if (weapon === 'AXE') {
        const n = (this.legendCount.get(id) ?? 0) + 1;
        this.legendCount.set(id, n);
        if (n % LEGEND.axeEvery === 0) {
          this.ctx.flash?.('WIND_RING', id, s.x, s.z, s.x, s.z, s.y, LEGEND.axeRadius);
          for (const b of this.alive()) {
            if (Math.hypot(b.m.x - s.x, b.m.z - s.z) > LEGEND.axeRadius + this.radius(b) || Math.abs(this.centerY(b) - (s.y + 0.9)) > 2 + this.radius(b)) continue;
            const r = roll();
            this.damage(b, r.dmg * LEGEND.axeMul, p, t, { crit: r.crit, magic: true });
          }
        }
      }
    }
  }

  /** Truyền thuyết of the plain ranged weapons: Mưa Tên, Đạn Nảy, Đạn Nổ Xuyên Giáp. */
  private rangedLegend(p: GamePlayer, weapon: WeaponId, dmg: number, first: MonsterBrain | null, end: { x: number; y: number; z: number }, t: number): void {
    if (weapon === 'BOW') {
      const n = (this.legendCount.get(p.id) ?? 0) + 1;
      this.legendCount.set(p.id, n);
      if (n % LEGEND.rainEvery !== 0) return;
      const c = first ? { x: first.m.x, y: first.m.y, z: first.m.z } : end;
      this.ctx.flash?.('ARROW_RAIN', p.id, c.x, c.z, c.x, c.z, c.y, LEGEND.rainRadius);
      this.specials.schedule(t + LEGEND.rainDelay, (tt) => {
        for (const b of this.alive()) {
          if (Math.hypot(b.m.x - c.x, b.m.z - c.z) > LEGEND.rainRadius + this.radius(b)) continue;
          this.damage(b, dmg * LEGEND.rainMul, p, tt, { magic: true });
        }
      });
    } else if (weapon === 'GUN' && first) {
      // Đạn Nảy: the bullet hops on to the nearest monsters.
      let from = first;
      const seen = new Set([first]);
      for (let k = 0; k < LEGEND.bounces; k++) {
        let next: MonsterBrain | null = null;
        let best: number = LEGEND.bounceRange;
        for (const o of this.alive()) {
          if (seen.has(o)) continue;
          const d = Math.hypot(o.m.x - from.m.x, o.m.z - from.m.z);
          if (d < best) {
            best = d;
            next = o;
          }
        }
        if (!next) break;
        seen.add(next);
        this.ctx.flash?.('SHOT', p.id, from.m.x, from.m.z, next.m.x, next.m.z, this.centerY(from), this.centerY(next));
        this.damage(next, dmg * LEGEND.bounceMul, p, t, { magic: true });
        from = next;
      }
    } else if (weapon === 'CROSSBOW') {
      // … and bursts where it ends.
      this.ctx.flash?.('EXPLODE', p.id, end.x, end.z);
      for (const b of this.alive()) {
        if (Math.hypot(b.m.x - end.x, b.m.z - end.z) > LEGEND.boltBlast + this.radius(b)) continue;
        this.damage(b, dmg * LEGEND.boltBlastMul, p, t, { magic: true });
      }
    }
  }

  /** A line of sword energy from the player (stops at walls); returns how far it went. */
  private energyLine(p: GamePlayer, yaw: number, len: number, width: number, dmg: number, knock: number, t: number): number {
    const s = p.sim.state;
    const chest = s.y + 0.9;
    const lx = Math.sin(yaw);
    const lz = Math.cos(yaw);
    const reach = this.wallT(s.x, chest, s.z, lx, 0, lz, len);
    for (const b of this.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const along = dx * lx + dz * lz;
      if (along < 0 || along > reach + this.radius(b) || Math.abs(dx * lz - dz * lx) > width + this.radius(b)) continue;
      if (Math.abs(this.centerY(b) - chest) > 2 + this.radius(b)) continue;
      this.damage(b, dmg, p, t, { magic: true });
      if (knock > 0 && !isBoss(b.m.kind)) {
        b.m.x += lx * knock;
        b.m.z += lz * knock;
      }
    }
    return reach;
  }

  /** The catapult this player is standing at (on the walkway), or −1. */
  engineAt(p: GamePlayer): number {
    const s = p.sim.state;
    if (s.y < 2) return -1;
    for (let side = 0; side < 4; side++) {
      const e = enginePoint(side);
      if (Math.hypot(s.x - e.x, s.z - e.z) < ENGINE.reach) return side;
    }
    return -1;
  }

  /** Máy bắn đá: a boulder flies along the aim and smashes down where it lands. */
  private fireEngine(side: number, p: GamePlayer, yaw: number, pitch: number, t: number): void {
    if (t < (this.engineReady[side] ?? 0)) return;
    this.engineReady[side] = t + ENGINE.cooldown;
    const s = p.sim.state;
    const oy = s.y + 1.5;
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = Math.cos(yaw) * cp;
    // Lands on the ground along the aim (or at max range), lobbing a little when aimed level.
    let along: number = ENGINE.range;
    if (dy < -0.02) along = Math.min(along, oy / -dy);
    const tx = s.x + dx * along;
    const tz = s.z + dz * along;
    const dist = Math.hypot(tx - s.x, tz - s.z);
    this.ctx.flash?.('BOULDER', p.id, s.x, s.z, tx, tz, oy, 0);
    this.shells.push({ x: tx, z: tz, at: t + dist / ENGINE.speed, by: p });
  }

  private updateShells(t: number): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i]!;
      if (t < sh.at) continue;
      this.shells.splice(i, 1);
      this.ctx.flash?.('EXPLODE', sh.by.id, sh.x, sh.z);
      for (const b of this.alive()) {
        if (b.m.y > 3 || Math.hypot(b.m.x - sh.x, b.m.z - sh.z) > ENGINE.radius + this.radius(b)) continue;
        this.damage(b, ENGINE.damage * (this.state.lastStand ? LAST_STAND.damageMul : 1), sh.by, t, { magic: true, pierceArmor: true });
        if (isBoss(b.m.kind)) continue;
        b.stunUntil = Math.max(b.stunUntil, t + ENGINE.stun);
        const ddx = b.m.x - sh.x;
        const ddz = b.m.z - sh.z;
        const d = Math.hypot(ddx, ddz) || 1;
        b.m.x += (ddx / d) * 2;
        b.m.z += (ddz / d) * 2;
      }
    }
  }

  /** Súng Máy / Súng Phun Lửa / Súng Băng / Súng Laser. */
  private gunSpecial(p: GamePlayer, special: 'SPRAY' | 'FLAME' | 'FROST' | 'BEAM', w: { damage: number; range: number; arc: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const eyeY = s.y + 1;
    if (special === 'FLAME') {
      // A cone of fire: everything inside burns.
      this.ctx.flash?.('FLAME', p.id, s.x, s.z, s.x + Math.sin(yaw) * w.range, s.z + Math.cos(yaw) * w.range, eyeY, eyeY);
      for (const b of this.alive()) {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d > w.range + this.radius(b) || Math.abs(this.centerY(b) - eyeY) > 2.5) continue;
        const ang = Math.acos(Math.max(-1, Math.min(1, (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1))));
        if (d > this.radius(b) && ang > w.arc) continue;
        const r = roll();
        this.damage(b, r.dmg, p, t, { crit: r.crit, magic: true });
        b.burnUntil = t + 3;
        b.burnDps = Math.max(b.burnDps, WEAPON_FX.flameBurn);
        b.burnBy = p;
      }
      return;
    }
    // A ray (jittered for the minigun); the laser goes through everything.
    const a = special === 'SPRAY' ? yaw + (this.ctx.rng() - 0.5) * 2 * w.arc : yaw;
    const pt = special === 'SPRAY' ? pitch + (this.ctx.rng() - 0.5) * w.arc : pitch;
    const cp = Math.cos(pt);
    const dx = Math.sin(a) * cp;
    const dy = Math.sin(pt);
    const dz = Math.cos(a) * cp;
    const hits: Array<{ b: MonsterBrain; along: number }> = [];
    const wall = this.wallT(s.x, eyeY, s.z, dx, dy, dz, w.range);
    for (const b of this.alive()) {
      const ox = b.m.x - s.x;
      const oy = this.aimY(b, s.x, eyeY, s.z, dx, dy, dz) - eyeY;
      const oz = b.m.z - s.z;
      const along = ox * dx + oy * dy + oz * dz;
      if (along < 0 || along > wall) continue;
      if (Math.hypot(ox - dx * along, oy - dy * along, oz - dz * along) > this.radius(b) + 0.45) continue;
      hits.push({ b, along });
    }
    hits.sort((x, y) => x.along - y.along);
    const struck = special === 'BEAM' ? hits : hits.slice(0, 1);
    const reach = special === 'BEAM' || struck.length === 0 ? wall : struck[0]!.along;
    this.ctx.flash?.('SHOT', p.id, s.x, s.z, s.x + dx * reach, s.z + dz * reach, eyeY, eyeY + dy * reach);
    const legend = p.state.weaponTier >= ULT_TIER;
    // Quá Nhiệt (minigun): after a couple of seconds of steady fire, hotter rounds that burn.
    let heatMul = 1;
    if (legend && special === 'SPRAY') {
      const hs = this.heat.get(p.id) ?? { start: t, last: -9 };
      if (t - hs.last > 0.35) hs.start = t;
      hs.last = t;
      this.heat.set(p.id, hs);
      if (t - hs.start >= LEGEND.heatAfter) {
        heatMul = LEGEND.heatMul;
        if (t - hs.start - LEGEND.heatAfter < 0.1) this.ctx.flash?.('OVERHEAT', p.id, s.x, s.z, s.x, s.z, eyeY, 0);
      }
    }
    // Tia Tụ Năng (laser): each beam in a row hits harder; the fifth bursts at its end.
    let focusMul = 1;
    if (legend && special === 'BEAM') {
      const fs = this.heat.get(p.id) ?? { start: 0, last: -9 };
      fs.start = t - fs.last > 1.6 ? 1 : fs.start + 1;
      fs.last = t;
      this.heat.set(p.id, fs);
      focusMul = 1 + LEGEND.focusStep * Math.min(LEGEND.focusMax, fs.start);
      if (fs.start % LEGEND.focusMax === 0) {
        const ex = s.x + dx * reach;
        const ez = s.z + dz * reach;
        this.ctx.flash?.('EXPLODE', p.id, ex, ez);
        for (const b of this.alive()) {
          if (Math.hypot(b.m.x - ex, b.m.z - ez) > LEGEND.focusBlast + this.radius(b)) continue;
          this.damage(b, w.damage * LEGEND.focusBlastMul, p, t, { magic: true });
        }
      }
    }
    for (const h of struck) {
      const r = roll();
      this.damage(h.b, r.dmg * heatMul * focusMul, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: true, pierceArmor: special === 'BEAM' });
      if (heatMul > 1 && h.b.m.state !== 'DIE') {
        h.b.burnUntil = t + 2;
        h.b.burnDps = Math.max(h.b.burnDps, w.damage * 2);
        h.b.burnBy = p;
      }
      if (special === 'FROST' && h.b.m.state !== 'DIE') {
        // Súng Băng: always chills; three hits freeze.
        h.b.frostMul = Math.min(h.b.frostMul, 0.5);
        h.b.frostUntil = t + 3;
        h.b.frostStacks++;
        if (h.b.frostStacks >= 3) {
          h.b.frostStacks = 0;
          h.b.stunUntil = Math.max(h.b.stunUntil, t + ELEMENTAL.freezeSeconds * (isBoss(h.b.m.kind) ? 0.3 : 1));
          // Vùng Băng Giá (Truyền thuyết): the freeze leaves an icy patch that slows everything on it.
          if (legend) {
            this.iceFields.push({ x: h.b.m.x, z: h.b.m.z, until: t + LEGEND.iceSeconds });
            const e = this.ctx.spawnEffect?.('ICE_FIELD', p.id, h.b.m.x, h.b.m.z, LEGEND.iceSeconds);
            if (e) e.y2 = LEGEND.iceRadius;
          }
        }
      }
    }
  }

  /**
   * Put a weapon in the bag (same weapon: keep the better one; full bag: replace the one in hand).
   * `hold`: take it in hand; otherwise the weapon in hand stays (only empty hands take the new one).
   */
  private giveWeapon(p: GamePlayer, weapon: WeaponId, tier: number, hold = true): void {
    const bag = parseShop(p.state.bag).filter((x) => x !== null);
    const same = bag.findIndex((b) => b.weapon === weapon);
    if (same >= 0) bag[same] = { weapon, tier: Math.max(tier, bag[same]!.tier), gem: bag[same]!.gem };
    else if (bag.length < BAG_SIZE) bag.push({ weapon, tier, gem: '' });
    else {
      const held = Math.max(0, bag.findIndex((b) => b.weapon === p.state.weapon));
      p.state.gold = Math.min(65535, p.state.gold + Math.floor(weaponPrice(bag[held]!.weapon, bag[held]!.tier) * GOLD.sellFrac));
      bag[held] = { weapon, tier, gem: '' };
    }
    p.state.bag = bag.map(formatBagEntry).join(',');
    const keep = bag.find((b) => b.weapon === p.state.weapon);
    const now = !hold && keep && p.state.weapon !== 'FIST' ? keep : bag.find((b) => b.weapon === weapon)!;
    p.state.weapon = now.weapon;
    p.state.weaponTier = now.tier;
  }

  /** G: get on (the last ridden / first owned mount) or off. */
  handleMount(id: string): void {
    const p = this.player(id);
    if (!p || p.state.downed) return;
    if (p.state.mount) {
      this.ride(p, '');
      return;
    }
    const owned = ownedMounts(p.state.mounts).filter((m) => this.mountHpOf(p, m) > 0);
    const want = this.lastMount.get(id);
    const pick = want && owned.includes(want as MountId) ? want : owned[0];
    if (pick) this.ride(p, pick);
  }

  /** Health left on an owned mount (one not ridden yet this wave is fresh). */
  private mountHpOf(p: GamePlayer, id: MountId): number {
    if (p.state.mount === id) return p.state.mountHp;
    return this.mountHpLeft.get(`${p.id}:${id}`) ?? mountHpMax(id, mountLevelOf(p.state.mounts, id));
  }

  /** Get on `mount` ('' = get off). Each mount keeps its own health until the next wave break. */
  private ride(p: GamePlayer, mount: string): void {
    const cur = p.state.mount;
    if (isMountId(cur)) this.mountHpLeft.set(`${p.id}:${cur}`, p.state.mountHp);
    if (isMountId(mount)) {
      const lvl = Math.max(1, mountLevelOf(p.state.mounts, mount));
      p.state.mountHp = this.mountHpOf(p, mount);
      p.state.mount = mount;
      p.state.moveMul = mountSpeed(mount, lvl);
      this.lastMount.set(p.id, mount);
    } else {
      p.state.mount = '';
      p.state.moveMul = this.footSpeed(p);
    }
  }

  /** Nâng cấp thú: one level up (new look, more health and damage, stronger skill). */
  private upgradeMount(p: GamePlayer, id: MountId, pay: (price: number) => boolean): void {
    const st = p.state;
    const levels = parseMountLevels(st.mounts);
    const lvl = levels[id];
    if (!lvl || lvl >= MOUNT_MAX_LEVEL || !pay(mountUpgradePrice(id, lvl))) return;
    levels[id] = lvl + 1;
    st.mounts = formatMounts(levels);
    this.mountHpLeft.delete(`${p.id}:${id}`); // comes out of the forge at full health
    if (st.mount === id) {
      st.moveMul = mountSpeed(id, lvl + 1);
      st.mountHp = mountHpMax(id, lvl + 1);
    }
  }

  /** Thú cưỡi in the shop: M_ buy (up to MOUNT_SLOTS), U_ upgrade, R_ ride this one, X_ sell. */
  private mountShop(p: GamePlayer, item: string, pay: (price: number) => boolean): void {
    const st = p.state;
    const id = item.slice(2);
    if (!isMountId(id)) return;
    const levels = parseMountLevels(st.mounts);
    const owned = id in levels;
    switch (item[0]) {
      case 'M':
        if (owned || Object.keys(levels).length >= MOUNT_SLOTS || !pay(MOUNTS[id].price)) return;
        levels[id] = 1;
        st.mounts = formatMounts(levels);
        this.mountHpLeft.delete(`${p.id}:${id}`);
        this.ride(p, id);
        break;
      case 'U':
        this.upgradeMount(p, id, pay);
        break;
      case 'R':
        if (owned && st.mount !== id && this.mountHpOf(p, id) > 0) this.ride(p, id);
        break;
      case 'X':
        if (!owned) return;
        if (st.mount === id) this.ride(p, '');
        st.gold += Math.floor(mountValue(id, levels[id]!) * MOUNT_SELL_FRAC);
        delete levels[id];
        st.mounts = formatMounts(levels);
        this.mountHpLeft.delete(`${p.id}:${id}`);
        if (this.lastMount.get(p.id) === id) this.lastMount.delete(p.id);
        break;
    }
  }

  /** Mounts fight too: the horse tramples, the wolf bites, the dragon breathes fire from above. */
  private mountAttacks(t: number, players: readonly GamePlayer[]): void {
    for (const p of players) {
      const id = p.state.mount;
      if (!isMountId(id) || t < (this.mountReady.get(p.id) ?? 0)) continue;
      const info = MOUNTS[id];
      const dmg = mountDamage(id, mountLevelOf(p.state.mounts, id));
      const s = p.sim.state;
      if (id === 'HORSE' && Math.hypot(s.vx, s.vz) < 3) continue; // tramples only at a run
      let target: MonsterBrain | null = null;
      let best: number = info.reach;
      for (const b of this.alive()) {
        const d = Math.hypot(b.m.x - s.x, b.m.z - s.z);
        if (d - this.radius(b) < best && (info.fly > 0 || Math.abs(this.centerY(b) - s.y) < 2.5)) {
          best = d - this.radius(b);
          target = b;
        }
      }
      if (!target) continue;
      this.mountReady.set(p.id, t + info.every);
      if (id === 'SWORD') {
        // A small sword-energy cut down at the nearest monster.
        this.ctx.flash?.('ESLASH', p.id, s.x, s.z, target.m.x, target.m.z, -1, 1.2);
        this.damage(target, dmg, p, t, { magic: true });
      } else if (id === 'EAGLE') {
        this.ctx.flash?.('FEATHER', p.id, s.x, s.z, target.m.x, target.m.z, s.y + 0.8, this.centerY(target));
        this.damage(target, dmg, p, t, { magic: true });
      } else if (id === 'DRAGON') {
        this.ctx.flash?.('ORB', p.id, s.x, s.z, target.m.x, target.m.z, s.y + 0.5, this.centerY(target));
        this.damage(target, dmg, p, t, { magic: true });
        target.burnUntil = t + 3;
        target.burnDps = Math.max(target.burnDps, 1.5);
        target.burnBy = p;
      } else {
        this.ctx.flash?.(id === 'HORSE' || id === 'BULL' ? 'SMASH' : 'SLASH', p.id, s.x, s.z, target.m.x, target.m.z);
        this.damage(target, dmg, p, t, { magic: true });
        if (!isBoss(target.m.kind)) {
          const dx = target.m.x - s.x;
          const dz = target.m.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          const knock = id === 'HORSE' ? 2.5 : id === 'BULL' ? 3 : 0.8;
          target.m.x += (dx / d) * knock;
          target.m.z += (dz / d) * knock;
        }
      }
    }
  }

  /**
   * A new weapon for `p` (shop slot / pickup). Owned already or room in the bag: taken now. Full bag:
   * a person is asked which weapon to drop (pendingWeapon) and nothing changes until they confirm;
   * bots just swap out the one in hand.
   */
  private offerWeapon(p: GamePlayer, weapon: WeaponId, tier: number, src: string): 'taken' | 'pending' {
    const bag = parseShop(p.state.bag).filter((x) => x !== null);
    if (p.state.isBot || bag.length < BAG_SIZE || bag.some((b) => b.weapon === weapon)) {
      // Picked up from the ground: it goes in the bag, you keep the weapon in hand (bought: you take it).
      this.giveWeapon(p, weapon, tier, p.state.isBot || !src.startsWith('P'));
      return 'taken';
    }
    p.state.pendingWeapon = `${weapon}:${tier}:${src}`;
    return 'pending';
  }

  /**
   * Túi đầy: drop bag slot `slot` for the pending weapon (-1 = keep the bag, leave the new one;
   * -2 = sell the new one where it lies, a pickup only).
   */
  private resolvePending(p: GamePlayer, slot: number): void {
    const st = p.state;
    const pend = parsePending(st.pendingWeapon);
    st.pendingWeapon = '';
    if (!pend) return;
    if (slot === -2 && pend.from === 'P') {
      const list = this.state.pickups;
      const i = list.findIndex((pk) => pk.id === pend.ref);
      const s = p.sim.state;
      if (i < 0 || Math.hypot(s.x - list[i]!.x, s.z - list[i]!.z) > PENDING_REACH) return;
      list.splice(i, 1);
      st.gold = Math.min(65535, st.gold + Math.floor(weaponPrice(pend.weapon, pend.tier) * GOLD.sellFrac));
      return;
    }
    if (slot < 0) {
      if (pend.from === 'P') this.declined.add(`${p.id}:${pend.ref}`);
      return;
    }
    const bag = parseShop(st.bag);
    if (!bag[slot]) return;
    if (pend.from === 'S') {
      const offer = shopOffers()[pend.ref];
      const price = weaponPrice(pend.weapon, pend.tier);
      if (!offer || offer.weapon !== pend.weapon || offer.tier !== pend.tier || st.gold < price) return;
      st.gold -= price;
    } else {
      const list = this.state.pickups;
      const i = list.findIndex((pk) => pk.id === pend.ref);
      const s = p.sim.state;
      if (i < 0 || Math.hypot(s.x - list[i]!.x, s.z - list[i]!.z) > PENDING_REACH) return;
      list.splice(i, 1);
    }
    const old = bag[slot]!;
    st.gold = Math.min(65535, st.gold + Math.floor(weaponPrice(old.weapon, old.tier) * GOLD.sellFrac));
    bag[slot] = { weapon: pend.weapon, tier: pend.tier, gem: '' };
    st.bag = bag.filter((b) => b !== null).map(formatBagEntry).join(',');
    // A pickup keeps the weapon in hand (unless that is the one dropped); a purchase is taken in hand.
    if (pend.from !== 'P' || old.weapon === st.weapon || !isWeaponId(st.weapon) || st.weapon === 'FIST') {
      st.weapon = pend.weapon;
      st.weaponTier = pend.tier;
    }
  }

  /** Switch to the weapon in bag slot `slot` (0–3). */
  handleSwap(id: string, slot: number): void {
    const p = this.player(id);
    if (!p || p.state.downed) return;
    const w = parseShop(p.state.bag)[slot];
    if (!w) return;
    p.state.weapon = w.weapon;
    p.state.weaponTier = w.tier;
  }

  /** Cửa hàng (any time; stock refreshes between waves): buy a weapon offer, a potion, a gate repair, an upgrade, or sell. */
  handleBuy(id: string, item: string): void {
    const p = this.player(id);
    if (!p || !isShopItem(item)) return;
    if (item[0] === 'D' && item.length === 2) {
      this.resolvePending(p, item === 'DX' ? -1 : item === 'DS' ? -2 : Number(item[1]));
      return;
    }
    // Down: you can still shop (gear up for when you are back) — just not drink a potion or mount up.
    if (p.state.downed && (item === 'POTION' || item.startsWith('R_'))) return;
    const st = p.state;
    const pay = (n: number): boolean => {
      if (st.gold < n) return false;
      st.gold -= n;
      return true;
    };
    if (item === 'POTION') {
      if (st.hp < this.maxHp(p) && pay(GOLD.potion)) st.hp = Math.min(this.maxHp(p), st.hp + GOLD.potionHeal);
    } else if (item === 'REPAIR') {
      const gates = this.state.gates;
      let worst = 0;
      for (let i = 1; i < 4; i++) if ((gates[i] ?? 0) < (gates[worst] ?? 0)) worst = i;
      if ((gates[worst] ?? 0) < this.state.gateMax && pay(GOLD.repair)) gates[worst] = Math.min(this.state.gateMax, (gates[worst] ?? 0) + this.state.gateMax * GOLD.repairFrac);
    } else if (item === 'UPGRADE') {
      if (isWeaponId(st.weapon) && st.weapon !== 'FIST' && st.weaponTier < MAX_TIER && pay(upgradePrice(st.weaponTier))) this.giveWeapon(p, st.weapon, st.weaponTier + 1);
    } else if (item === 'ARMOR' || item.startsWith('GUARD_')) {
      this.buyGear(p, item, pay);
    } else if (item.startsWith('G_')) {
      this.setGem(p, item.slice(2), pay);
    } else if (/^[MURX]_/.test(item)) {
      this.mountShop(p, item, pay);
    } else if (item in SHOP_EXTRAS) {
      this.buyExtra(p, item as ShopExtra, pay);
    } else if (item === 'L0' || item === 'L1' || item === 'L2') {
      this.relics.pick(p, Number(item[1]), this.elapsed);
    } else if (item === 'CALL') {
      this.callEarly(p, this.elapsed);
    } else if (item === 'SELL_REST') {
      // Bán nhanh: every weapon in the bag except the one in hand.
      const bag = parseShop(st.bag).filter((b) => b !== null);
      const keep = bag.filter((b) => b.weapon === st.weapon);
      for (const b of bag) if (b.weapon !== st.weapon) st.gold = Math.min(65535, st.gold + Math.floor(weaponPrice(b.weapon, b.tier) * GOLD.sellFrac));
      st.bag = keep.map(formatBagEntry).join(',');
    } else if (item === 'SELL') {
      if (isWeaponId(st.weapon) && st.weapon !== 'FIST') {
        st.gold += Math.floor(weaponPrice(st.weapon, st.weaponTier) * GOLD.sellFrac);
        const sold = st.weapon;
        const bag = parseShop(st.bag).filter((b) => b && b.weapon !== sold);
        st.bag = bag.map((b) => formatBagEntry(b!)).join(',');
        st.weapon = bag[0]?.weapon ?? '';
        st.weaponTier = bag[0]?.tier ?? 0;
      }
    } else {
      const slot = Number(item.slice(1));
      const offer = shopOffers()[slot];
      if (!offer || st.gold < weaponPrice(offer.weapon, offer.tier)) return;
      if (this.offerWeapon(p, offer.weapon, offer.tier, `S${slot}`) === 'pending') return;
      pay(weaponPrice(offer.weapon, offer.tier));
    }
  }

  /** The extra shop items (cards, element stone, turret, shield …). */
  private buyExtra(p: GamePlayer, item: ShopExtra, pay: (n: number) => boolean): void {
    const st = p.state;
    const price = SHOP_EXTRAS[item].price;
    const t = this.elapsed;
    switch (item) {
      case 'CARD':
        // Each one costs more (60, 90, 130…); nothing to offer → not sold.
        {
          const kit = parseKit(st.kit);
          if (st.perkOffer !== '' || st.classOffer !== '' || this.dealPerks(p).length === 0 || !pay(cardPrice(kit.cards))) return;
          kit.cards++;
          st.kit = formatKit(kit);
        }
        st.perkOffer = this.dealPerks(p).join(',');
        if (st.heroClass === '') {
          st.classOffer = this.classFor(p);
        }
        return;
      case 'ESTONE':
        if (st.element === '' || st.elementLevel >= ELEMENT_MAX_LEVEL || !pay(price)) return;
        st.elementLevel++;
        return;
      case 'ESWAP':
        // Đá Chuyển Hóa: one new pick of the element (during a break).
        if (st.element === '' || st.elementRepick || this.state.wave === 0 || !pay(price)) return;
        st.elementRepick = true;
        return;
      case 'FORTIFY': {
        if (!pay(price)) return;
        const add = SHOP_EXTRAS.FORTIFY.amount;
        this.state.gateMax += add;
        for (let i = 0; i < 4; i++) if ((this.state.gates[i] ?? 0) > 0) this.state.gates[i] = (this.state.gates[i] ?? 0) + add;
        for (let i = 0; i < 4; i++) {
          const g = sidePoint(i, MAP.wallOut, 0);
          this.ctx.flash?.('REPAIR', p.id, g.x, g.z);
        }
        return;
      }
      case 'TURRET': {
        if (!pay(price)) return;
        const s = p.sim.state;
        const info = SHOP_EXTRAS.TURRET;
        const e = this.ctx.spawnEffect?.('BALLISTA', p.id, s.x, s.z, info.seconds) ?? null;
        if (e) {
          e.y = s.y;
          e.yaw = s.yaw;
        }
        this.turrets.push({ owner: p, x: s.x, y: s.y, z: s.z, until: t + info.seconds, next: t + 0.5, e });
        return;
      }
      case 'SHIELD':
        if (st.shield >= SHOP_EXTRAS.SHIELD.amount || !pay(price)) return;
        st.shield = SHOP_EXTRAS.SHIELD.amount;
        return;
      case 'RAGE':
        if (st.rage >= 1 || !pay(price)) return;
        st.rage = 1;
        return;
      case 'MEDIC': {
        const anyone = this.ctx.players.some((o) => o.state.downed && o.state.roundState === 'ACTIVE');
        if ((st.hp >= this.maxHp(p) && !anyone) || !pay(price)) return;
        st.hp = this.maxHp(p);
        for (const o of this.ctx.players) {
          if (!o.state.downed || o.state.roundState !== 'ACTIVE') continue;
          this.standUp(o, this.maxHp(o), t);
          this.ctx.tryRescue?.(o.id);
          this.ctx.flash?.('RESCUE', o.id, o.sim.state.x, o.sim.state.z);
        }
        return;
      }
    }
  }

  /** Tháp Pháo: each ballista shoots the nearest monster in range. */
  private updateTurrets(t: number): void {
    const info = SHOP_EXTRAS.TURRET;
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const tu = this.turrets[i]!;
      if (t >= tu.until) {
        this.turrets.splice(i, 1);
        continue;
      }
      if (t < tu.next) continue;
      let best: MonsterBrain | null = null;
      let bestD: number = info.range;
      for (const b of this.alive()) {
        const d = Math.hypot(b.m.x - tu.x, b.m.z - tu.z);
        if (d < bestD + this.radius(b)) {
          bestD = d;
          best = b;
        }
      }
      if (!best) continue;
      tu.next = t + info.every;
      const yaw = Math.atan2(best.m.x - tu.x, best.m.z - tu.z);
      if (tu.e) tu.e.yaw = yaw;
      this.ctx.flash?.('SHOT', '', tu.x + Math.sin(yaw) * 0.8, tu.z + Math.cos(yaw) * 0.8, best.m.x, best.m.z, tu.y + 1, this.centerY(best));
      this.damage(best, info.damage * (1 + this.state.wave * 0.15), tu.owner, t, { magic: true });
    }
  }

  /** Four random weapons for this break (better ones later on). */
  /** The shop sells every weapon at Thường (Nâng upgrades it): nothing to stock any more. */
  private stockShop(_p: GamePlayer): void {
    // (kept so the wave break code reads the same)
  }

  /** Max health (Giáp adds to it). */
  private maxHp(p: GamePlayer): number {
    return maxHpFor(parseKit(p.state.kit).armor);
  }

  /** Giáp: the next armour level; Khiên: a shield (the tower shield slows you a little). */
  private buyGear(p: GamePlayer, item: string, pay: (n: number) => boolean): void {
    const kit = parseKit(p.state.kit);
    if (item === 'ARMOR') {
      if (kit.armor >= ARMOR.length || !pay(ARMOR[kit.armor]!.price)) return;
      kit.armor++;
      p.state.kit = formatKit(kit);
      p.state.hp = Math.min(this.maxHp(p), p.state.hp + ARMOR[kit.armor - 1]!.hp - (kit.armor > 1 ? ARMOR[kit.armor - 2]!.hp : 0));
      return;
    }
    const g = item.slice(6);
    if (!isGuardId(g) || kit.guard === g || !pay(GUARDS[g].price)) return;
    kit.guard = g;
    p.state.kit = formatKit(kit);
    if (!p.state.mount) p.state.moveMul = this.footSpeed(p);
  }

  private dropGold(x: number, z: number, value: number, t: number): void {
    if (value <= 0) return;
    const c = new Coin();
    c.id = this.nextId++;
    c.x = x + (this.ctx.rng() - 0.5);
    c.z = z + (this.ctx.rng() - 0.5);
    c.value = Math.min(255, value);
    this.state.coins.push(c);
    this.coinExpire.set(c.id, t + GOLD.seconds);
  }

  /** Coins fly to whoever is close (magnet) and are picked up on touch — yours to keep. */
  private updateCoins(dt: number, t: number, players: readonly GamePlayer[]): void {
    const list = this.state.coins;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i]!;
      if (t >= (this.coinExpire.get(c.id) ?? t + 1)) {
        list.splice(i, 1);
        continue;
      }
      let best: GamePlayer | null = null;
      let bestD: number = GOLD.magnet;
      for (const p of players) {
        const d = Math.hypot(p.sim.state.x - c.x, p.sim.state.z - c.z);
        // Flying low on the dragon picks coins up too.
        if (d < bestD && p.sim.state.y < (mountFlies(p.state.mount) ? 6 : 3.5)) {
          bestD = d;
          best = p;
        }
      }
      if (!best) continue;
      if (bestD < GOLD.pickup) {
        best.state.gold = Math.min(65000, best.state.gold + c.value);
        list.splice(i, 1);
        continue;
      }
      const k = Math.min(1, (12 * dt) / bestD);
      c.x += (best.sim.state.x - c.x) * k;
      c.z += (best.sim.state.z - c.z) * k;
    }
  }

  /** Búa Tạ / Súng Săn / Gậy Phép. */
  private specialAttack(p: GamePlayer, special: 'SPREAD' | 'ORB' | 'SMASH', w: { damage: number; range: number; arc: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const eyeY = s.y + 1;
    const ray = (a: number, pt: number, range: number): { b: MonsterBrain | null; along: number; dx: number; dy: number; dz: number } => {
      const cp = Math.cos(pt);
      const dx = Math.sin(a) * cp;
      const dy = Math.sin(pt);
      const dz = Math.cos(a) * cp;
      let best: MonsterBrain | null = null;
      let bestT = this.wallT(s.x, eyeY, s.z, dx, dy, dz, range);
      for (const b of this.alive()) {
        const ox = b.m.x - s.x;
        const oy = this.aimY(b, s.x, eyeY, s.z, dx, dy, dz) - eyeY;
        const oz = b.m.z - s.z;
        const along = ox * dx + oy * dy + oz * dz;
        if (along < 0 || along > bestT) continue;
        if (Math.hypot(ox - dx * along, oy - dy * along, oz - dz * along) > this.radius(b) + 0.45) continue;
        best = b;
        bestT = along;
      }
      return { b: best, along: bestT, dx, dy, dz };
    };
    if (special === 'SPREAD') {
      // Súng Săn: a cone of pellets — devastating up close.
      for (let i = 0; i < WEAPON_FX.pellets; i++) {
        const a = yaw + (i / (WEAPON_FX.pellets - 1) - 0.5) * 2 * w.arc + (this.ctx.rng() - 0.5) * 0.08;
        const pt = pitch + (this.ctx.rng() - 0.5) * 0.12;
        const hit = ray(a, pt, w.range);
        this.ctx.flash?.('SHOT', p.id, s.x, s.z, s.x + hit.dx * hit.along, s.z + hit.dz * hit.along, eyeY, eyeY + hit.dy * hit.along);
        if (hit.b) {
          const r = roll();
          this.damage(hit.b, r.dmg, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: i === 0 });
          // Đạn Lửa Chùm (Truyền thuyết): burning pellets that shove.
          if (p.state.weaponTier >= ULT_TIER && hit.b.m.state !== 'DIE') {
            hit.b.burnUntil = t + 3;
            hit.b.burnDps = Math.max(hit.b.burnDps, w.damage * LEGEND.pelletBurn);
            hit.b.burnBy = p;
            if (!isBoss(hit.b.m.kind)) {
              hit.b.m.x += hit.dx * LEGEND.pelletKnock;
              hit.b.m.z += hit.dz * LEGEND.pelletKnock;
            }
          }
        }
      }
      return;
    }
    let cx: number;
    let cz: number;
    let cy: number;
    let radius: number;
    if (special === 'ORB') {
      // Gậy Phép: an orb flies to the first monster (or the ground / max range) and bursts.
      const hit = ray(yaw, pitch, w.range);
      let along = hit.along;
      if (!hit.b && hit.dy < -1e-3) along = Math.min(along, -eyeY / hit.dy);
      cx = s.x + hit.dx * along;
      cz = s.z + hit.dz * along;
      cy = eyeY + hit.dy * along;
      radius = WEAPON_FX.orbRadius;
      this.ctx.flash?.('ORB', p.id, s.x, s.z, cx, cz, eyeY, cy);
    } else {
      // Búa Tạ: slam the ground in front — everything around is hurt, stunned and knocked up.
      cx = s.x + Math.sin(yaw) * w.range * 0.6;
      cz = s.z + Math.cos(yaw) * w.range * 0.6;
      cy = s.y;
      radius = WEAPON_FX.smashRadius;
      this.ctx.flash?.('SLASH', p.id, s.x, s.z, s.x + Math.sin(yaw) * w.range, s.z + Math.cos(yaw) * w.range);
      this.ctx.flash?.('SMASH', p.id, cx, cz);
    }
    let first = true;
    for (const b of this.alive()) {
      if (Math.hypot(b.m.x - cx, b.m.z - cz) > radius + this.radius(b) || Math.abs(this.centerY(b) - cy) > radius + 1.5) continue;
      const r = roll();
      this.damage(b, r.dmg, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: first, pierceArmor: special === 'SMASH' });
      first = false;
      if (special === 'SMASH' && !isBoss(b.m.kind)) {
        b.stunUntil = Math.max(b.stunUntil, t + WEAPON_FX.smashStun);
        const dx = b.m.x - cx;
        const dz = b.m.z - cz;
        const d = Math.hypot(dx, dz) || 1;
        b.m.x += (dx / d) * 1.2;
        b.m.z += (dz / d) * 1.2;
      }
    }
    // Bom Chùm (Pháo Tay, Truyền thuyết): four bomblets scatter and go off around the blast.
    if (special === 'ORB' && p.state.weaponTier >= ULT_TIER) {
      const base = w.damage;
      for (let k = 0; k < LEGEND.bomblets; k++) {
        const a = (k / LEGEND.bomblets) * Math.PI * 2 + this.ctx.rng();
        const bx = cx + Math.cos(a) * LEGEND.bombletRing;
        const bz = cz + Math.sin(a) * LEGEND.bombletRing;
        this.specials.schedule(t + 0.3 + k * 0.06, (tt) => {
          this.ctx.flash?.('POP', p.id, bx, bz, bx, bz, 0, LEGEND.bombletRadius);
          for (const o of this.alive()) {
            if (Math.hypot(o.m.x - bx, o.m.z - bz) > LEGEND.bombletRadius + this.radius(o)) continue;
            this.damage(o, base * LEGEND.bombletMul, p, tt, { magic: true });
          }
        });
      }
    }
  }

  /**
   * Găng Nguyên Tố: 1 + tier orbs in a fan, each bursting where it hits (monster, wall or ground) with
   * the player's element; from Truyền thuyết each element adds its own special.
   */
  private elementOrbs(p: GamePlayer, w: { damage: number; range: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const eyeY = s.y + 1;
    const tier = p.state.weaponTier;
    const n = 1 + tier;
    const el = p.state.element;
    const radius = GAUNTLET_FX.radius + GAUNTLET_FX.radiusPerTier * tier;
    const special = tier >= ULT_TIER;
    if (tier >= GIANT_ORB.fromTier) {
      this.giantOrb(p, w, roll, yaw, pitch, t);
      return;
    }
    for (let k = 0; k < n; k++) {
      const a = yaw + (k - (n - 1) / 2) * GAUNTLET_FX.spread;
      const cp = Math.cos(pitch);
      const dx = Math.sin(a) * cp;
      const dy = Math.sin(pitch);
      const dz = Math.cos(a) * cp;
      // Không gian (BLINK) orbs at Truyền thuyết pass through walls.
      let along = special && el === 'BLINK' ? w.range : this.wallT(s.x, eyeY, s.z, dx, dy, dz, w.range);
      for (const b of this.alive()) {
        const ox = b.m.x - s.x;
        const oy = this.aimY(b, s.x, eyeY, s.z, dx, dy, dz) - eyeY;
        const oz = b.m.z - s.z;
        const t2 = ox * dx + oy * dy + oz * dz;
        if (t2 < 0 || t2 > along) continue;
        if (Math.hypot(ox - dx * t2, oy - dy * t2, oz - dz * t2) > this.radius(b) + 0.45) continue;
        along = t2;
      }
      if (dy < -1e-3) along = Math.min(along, -eyeY / dy);
      const cx = s.x + dx * along;
      const cz = s.z + dz * along;
      const cy = eyeY + dy * along;
      this.ctx.flash?.('EORB', p.id, s.x, s.z, cx, cz, eyeY, cy);
      this.orbBlast(p, cx, cy, cz, radius, GAUNTLET_FX.orbMul, roll, el, special, t, k === 0);
      // Phân thân: every orb bursts twice.
      if (special && el === 'CLONE') {
        const r = this.ctx.rng() * Math.PI * 2;
        this.orbBlast(p, cx + Math.cos(r) * 1.6, cy, cz + Math.sin(r) * 1.6, radius * 0.7, GAUNTLET_FX.orbMul * 0.6, roll, el, false, t, false);
      }
    }
  }

  /** One giant orb: a big burst, then a lingering sphere that hurts and afflicts monsters inside. */
  private giantOrb(p: GamePlayer, w: { damage: number; range: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const eyeY = s.y + 1;
    const tier = p.state.weaponTier;
    const el = p.state.element;
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = Math.cos(yaw) * cp;
    const h = el === 'BLINK' ? { along: w.range } : this.rayHit(s.x, eyeY, s.z, dx, dy, dz, w.range);
    let along = h.along;
    if (dy < -1e-3) along = Math.min(along, -eyeY / dy);
    const cx = s.x + dx * along;
    const cz = s.z + dz * along;
    const cy = Math.max(0.6, eyeY + dy * along);
    const radius = giantOrbRadius(tier);
    const seconds = giantOrbSeconds(tier);
    this.ctx.flash?.('EORB', p.id, s.x, s.z, cx, cz, eyeY, cy);
    // The burst (with the element's special, like the small orbs at Truyền thuyết).
    this.orbBlast(p, cx, cy, cz, radius, GIANT_ORB.burstMul, roll, el, true, t, true);
    // Every orb of the ring thrown: they all fly up and become the Thái Cực millstone over the aim.
    const thrown = (this.ringThrown.get(p.id) ?? 0) + 1;
    if (thrown >= orbRingSize(tier)) {
      this.ringThrown.set(p.id, 0);
      this.ctx.flash?.('TAIJI_MILL', p.id, cx, cz, s.x, s.z, TAIJI_MILL.fall, TAIJI_MILL.radius);
      this.mills.push({ p, x: cx, z: cz, landAt: t + TAIJI_MILL.fall, endAt: t + TAIJI_MILL.fall + TAIJI_MILL.hold, nextGrind: t + TAIJI_MILL.fall + TAIJI_MILL.grindEvery, landed: false, base: w.damage, roll, trapped: new Set() });
    } else this.ringThrown.set(p.id, thrown);
    const e = this.ctx.spawnEffect?.('ESPHERE', p.id, cx, cz, seconds) ?? null;
    if (e) {
      e.y = Math.max(0, cy - radius * 0.4);
      e.y1 = ELEMENT_IDS.indexOf(el as (typeof ELEMENT_IDS)[number]) + 1;
      e.y2 = radius;
    }
    this.spheres.push({ p, x: cx, y: cy, z: cz, r: radius, until: t + seconds, next: t + GIANT_ORB.every, el, dmg: w.damage * GIANT_ORB.tickMul, base: w.damage });
  }

  /**
   * Thái Cực millstones: while one falls nothing inside can leave (bosses are too big to be held, but
   * still crushed); it lands, crushes everything under it, holds it floating and grinds for a moment.
   */
  private updateMills(t: number): void {
    for (let i = this.mills.length - 1; i >= 0; i--) {
      const m = this.mills[i]!;
      if (t >= m.endAt) {
        this.mills.splice(i, 1);
        continue;
      }
      const R = TAIJI_MILL.radius;
      const inside = (b: MonsterBrain): boolean => Math.hypot(b.m.x - m.x, b.m.z - m.z) <= R + this.radius(b);
      if (!m.landed) {
        // Falling: whoever is inside stays inside (pushed back to the wall of the circle).
        for (const b of this.alive()) {
          if (isBoss(b.m.kind)) continue;
          const dx = b.m.x - m.x;
          const dz = b.m.z - m.z;
          const d = Math.hypot(dx, dz);
          if (inside(b)) m.trapped.add(b);
          if (m.trapped.has(b) && d > R - 0.4) {
            b.m.x = m.x + (dx / (d || 1)) * (R - 0.4);
            b.m.z = m.z + (dz / (d || 1)) * (R - 0.4);
          }
        }
        if (t < m.landAt) continue;
        // It lands: crush what is inside, hold it floating for the time it stays on the ground.
        m.landed = true;
        this.ctx.flash?.('TAIJI_LAND', m.p.id, m.x, m.z, m.x, m.z, 0, R);
        for (const b of this.alive()) {
          if (!inside(b)) continue;
          const r = m.roll();
          this.damage(b, r.dmg * TAIJI_MILL.landMul, m.p, t, { crit: r.crit, magic: true });
          if (b.m.state !== 'DIE') this.elements.hold(b, m.endAt + 0.15, t);
        }
        continue;
      }
      if (t < m.nextGrind) continue;
      m.nextGrind = t + TAIJI_MILL.grindEvery;
      for (const b of this.alive()) {
        if (!inside(b)) continue;
        const r = m.roll();
        this.damage(b, r.dmg * TAIJI_MILL.grindMul, m.p, t, { magic: true });
      }
    }
  }

  /** Giant-orb spheres: every tick, monsters inside are hurt and get the element's status. */
  private updateSpheres(t: number): void {
    for (let i = this.spheres.length - 1; i >= 0; i--) {
      const sp = this.spheres[i]!;
      if (t >= sp.until) {
        this.spheres.splice(i, 1);
        continue;
      }
      if (t < sp.next) continue;
      sp.next = t + GIANT_ORB.every;
      for (const b of this.alive()) {
        if (Math.hypot(b.m.x - sp.x, b.m.z - sp.z) > sp.r + this.radius(b) || Math.abs(this.centerY(b) - sp.y) > sp.r + 1) continue;
        this.damage(b, sp.dmg, sp.p, t, { magic: true });
        if (b.m.state !== 'DIE' && sp.el) this.classes.applyElement(sp.el, b, sp.p, t, sp.x, sp.z);
        // Gió / Hoán đổi: the sphere pulls monsters toward its middle.
        if ((sp.el === 'WIND' || sp.el === 'SWAP') && !isBoss(b.m.kind)) {
          b.m.x += (sp.x - b.m.x) * 0.15;
          b.m.z += (sp.z - b.m.z) * 0.15;
        }
      }
    }
  }

  private orbBlast(p: GamePlayer, cx: number, cy: number, cz: number, radius: number, mul: number, roll: () => { dmg: number; crit: boolean }, el: string, special: boolean, t: number, weaponHit: boolean): void {
    this.ctx.flash?.('EBLAST', p.id, cx, cz, cx, cz, cy, radius);
    const s = p.sim.state;
    const hit: MonsterBrain[] = [];
    for (const b of this.alive()) {
      if (Math.hypot(b.m.x - cx, b.m.z - cz) > radius + this.radius(b) || Math.abs(this.centerY(b) - cy) > radius + 1.5) continue;
      const r = roll();
      this.damage(b, r.dmg * mul, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: weaponHit && hit.length === 0 });
      if (b.m.state !== 'DIE' && el) this.classes.applyElement(el, b, p, t, cx, cz);
      hit.push(b);
    }
    if (!special || !el) return;
    switch (el) {
      case 'FIRE':
        this.elements.addZone('FIREPATCH', p, cx, cz, radius * 0.8, 3, p.state.elementLevel, undefined, t);
        break;
      case 'WIND':
        this.elements.addZone('VORTEX', p, cx, cz, radius, 2.5, p.state.elementLevel, undefined, t);
        break;
      case 'WATER':
        // Huyền Thủy: the splash slows hard (it holds monsters, it does not push them away).
        for (const b of hit) {
          b.frostUntil = Math.max(b.frostUntil, t + 2.5);
          b.frostMul = Math.min(b.frostMul || 1, isBoss(b.m.kind) ? 0.75 : 0.45);
        }
        break;
      case 'THUNDER': {
        let from = hit[0];
        const seen = new Set(hit);
        for (let k = 0; from && k < 3; k++) {
          let next: MonsterBrain | null = null;
          let best = 7;
          for (const o of this.alive()) {
            if (seen.has(o)) continue;
            const d = Math.hypot(o.m.x - from.m.x, o.m.z - from.m.z);
            if (d < best) {
              best = d;
              next = o;
            }
          }
          if (!next) break;
          seen.add(next);
          this.ctx.flash?.('ZAP', p.id, from.m.x, from.m.z, next.m.x, next.m.z, this.centerY(from), this.centerY(next));
          this.damage(next, roll().dmg * mul, p, t, { magic: true });
          from = next;
        }
        break;
      }
      case 'EARTH':
        this.ctx.flash?.('QUAKE', p.id, cx, cz);
        for (const b of hit) b.stunUntil = Math.max(b.stunUntil, t + 1.2 * (isBoss(b.m.kind) ? 0.3 : 1));
        break;
      case 'DARK':
        for (const b of hit) if (!isBoss(b.m.kind)) b.confusedUntil = Math.max(b.confusedUntil, t + 3);
        break;
      case 'SWAP':
        // Hoán đổi: everything nearby is yanked into the blast.
        for (const b of this.alive()) {
          if (isBoss(b.m.kind) || Math.hypot(b.m.x - cx, b.m.z - cz) > radius * 2.2) continue;
          b.m.x += (cx - b.m.x) * 0.7;
          b.m.z += (cz - b.m.z) * 0.7;
        }
        break;
      default:
        break;
    }
  }

  /** First monster along a ray (up to the first wall or `range`), or null; `skip` monsters are ignored. */
  private rayHit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, range: number, skip?: ReadonlySet<MonsterBrain>): { b: MonsterBrain | null; along: number } {
    let along = this.wallT(ox, oy, oz, dx, dy, dz, range);
    let best: MonsterBrain | null = null;
    for (const b of this.alive()) {
      if (skip?.has(b)) continue;
      const vx = b.m.x - ox;
      const vy = this.aimY(b, ox, oy, oz, dx, dy, dz) - oy;
      const vz = b.m.z - oz;
      const t2 = vx * dx + vy * dy + vz * dz;
      if (t2 < 0 || t2 > along) continue;
      if (Math.hypot(vx - dx * t2, vy - dy * t2, vz - dz * t2) > this.radius(b) + 0.45) continue;
      along = t2;
      best = b;
    }
    return { b: best, along };
  }

  /** Phi Kiếm, Phiên Thiên Ấn, Phi Tiêu Phân Ảnh. */
  private mysticWeapon(p: GamePlayer, special: 'FLYSWORD' | 'SEAL' | 'SHURIKEN', w: { damage: number; range: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const eyeY = s.y + 1;
    const tier = p.state.weaponTier;
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = Math.cos(yaw) * cp;
    if (special === 'FLYSWORD') {
      // The next sword of the fan flies out, piercing a couple of monsters, and comes back.
      const swords = Math.min(FLYSWORD_FX.max, FLYSWORD_FX.base + tier);
      // Higher tiers send 2–3 swords at once, fanned slightly.
      const throws = swordsPerThrow(tier);
      let reach = 0;
      let first = true;
      for (let j = 0; j < throws; j++) {
        const n = (this.swordIndex.get(p.id) ?? 0) % swords;
        this.swordIndex.set(p.id, n + 1);
        const a = yaw + (j - (throws - 1) / 2) * 0.08;
        const ddx = Math.sin(a) * cp;
        const ddz = Math.cos(a) * cp;
        const hit = new Set<MonsterBrain>();
        let r0 = 0;
        for (let k = 0; k < FLYSWORD_FX.pierce; k++) {
          const h = this.rayHit(s.x, eyeY, s.z, ddx, dy, ddz, w.range, hit);
          r0 = h.along;
          if (!h.b) break;
          hit.add(h.b);
        }
        if (hit.size === 0 && dy < -1e-3) r0 = Math.min(r0, -eyeY / dy);
        reach = Math.max(reach, r0);
        this.ctx.flash?.('FLYSWORD', p.id, s.x, s.z, s.x + ddx * r0, s.z + ddz * r0, n, eyeY + dy * r0);
        for (const b of hit) {
          const r = roll();
          this.damage(b, r.dmg, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: first });
          first = false;
        }
      }
      // Kiếm Trận: every `mergeEvery`-th throw the whole fan goes up, becomes one giant sword and drops on the aim.
      const count = (this.swordCount.get(p.id) ?? 0) + 1;
      this.swordCount.set(p.id, count);
      if (tier >= ULT_TIER && count % FLYSWORD_FX.mergeEvery === 0) {
        // Vạn Kiếm Quy Tông.
        // On the first monster in the aim, else where the aim meets the ground, else mergeReach ahead.
        const first = this.rayHit(s.x, eyeY, s.z, dx, dy, dz, w.range);
        const along = first.b ? first.along : dy < -1e-3 ? Math.min(w.range, -eyeY / dy) : FLYSWORD_FX.mergeReach;
        const cx = s.x + Math.sin(yaw) * cp * along;
        const cz = s.z + Math.cos(yaw) * cp * along;
        this.ctx.flash?.('SKY_SWORD', p.id, s.x, s.z, cx, cz, swords, FLYSWORD_FX.mergeRadius);
        this.skyDrops.push({ p, x: cx, z: cz, fromX: s.x, fromZ: s.z, radius: FLYSWORD_FX.mergeRadius, mul: FLYSWORD_FX.mergeMul, knock: 2, roll, at: t + FLYSWORD_FX.mergeFall });
      }
      return;
    }
    if (special === 'SEAL') {
      // The seal lands where the aim meets a monster, a wall or the ground.
      const h = this.rayHit(s.x, eyeY, s.z, dx, dy, dz, w.range);
      let along = h.along;
      if (!h.b && dy < -1e-3) along = Math.min(along, -eyeY / dy);
      const tx = s.x + dx * along;
      const tz = s.z + dz * along;
      const ty = h.b ? h.b.m.y : Math.max(0, eyeY + dy * along - 0.2);
      const radius = SEAL_FX.radius + SEAL_FX.radiusPerTier * tier;
      this.ctx.flash?.('SEAL', p.id, s.x, s.z, tx, tz, ty, radius);
      const r = roll();
      this.seals.push({ p, x: tx, y: ty, z: tz, radius, dmg: r.dmg, crit: r.crit, at: t + SEAL_FX.fall });
      return;
    }
    this.shurikenThrow(p, w, roll, yaw, pitch, t);
  }

  /**
   * Phi Tiêu Phân Ảnh: curved stars that split into fans, stick in what they hit and blow as Bạo Phù;
   * Phong Ma Thủ Lý Kiếm / Vạn Ảnh Phi Tiêu every few throws; Ảnh Phân Thân throw with you.
   */
  private shurikenThrow(p: GamePlayer, w: { range: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const tier = p.state.weaponTier;
    const n = (this.shuriCount.get(p.id) ?? 0) + 1;
    this.shuriCount.set(p.id, n);
    this.starFan(p, s.x, s.y + 1, s.z, yaw, pitch, w.range, roll, t, 1, true);
    // Ảnh Phân Thân: two shadow ninjas join for a while and throw with you.
    if (tier >= SHURIKEN_FX.cloneTier && n % SHURIKEN_FX.cloneEvery === 0 && !this.ninjaClones.has(p.id)) {
      const effects: import('@sp/shared/schema').ElementEffect[] = [];
      for (let k = 0; k < 2; k++) {
        const e = this.ctx.spawnEffect?.('SHADOW', p.id, s.x, s.z, SHURIKEN_FX.cloneSeconds);
        if (!e) continue;
        e.y1 = 1; // the ninja look (black, smoke)
        effects.push(e);
      }
      this.ninjaClones.set(p.id, { p, until: t + SHURIKEN_FX.cloneSeconds, effects });
      this.updateNinjaClones(t);
    }
    const clones = this.ninjaClones.get(p.id);
    if (clones) for (const e of clones.effects) this.starFan(p, e.x, s.y + 1, e.z, yaw, pitch, w.range, roll, t, SHURIKEN_FX.cloneMul, false);
    if (tier >= ULT_TIER && n % SHURIKEN_FX.fumaEvery === 0) {
      if (tier >= MAX_TIER) this.starRain(p, roll, t);
      else this.fuma(p, yaw, roll, t);
    }
  }

  /** One star (and its fans) from (x, y, z): the hits land when the star gets there. */
  private starFan(p: GamePlayer, x: number, y: number, z: number, yaw: number, pitch: number, range: number, roll: () => { dmg: number; crit: boolean }, t: number, mul: number, main: boolean): void {
    const tier = p.state.weaponTier;
    const cp = Math.cos(pitch);
    const dy = Math.sin(pitch);
    const fans = tier >= ULT_TIER ? 2 : 1;
    const split = 2 + tier;
    let starts: Array<{ x: number; y: number; z: number; yaw: number; at: number }> = [{ x, y, z, yaw, at: t }];
    let left = range;
    for (let level = 0; level <= fans && starts.length > 0; level++) {
      const seg = level < fans ? SHURIKEN_FX.splitAt : left;
      const next: typeof starts = [];
      for (const st of starts) {
        const sx = Math.sin(st.yaw) * cp;
        const sz = Math.cos(st.yaw) * cp;
        const h = this.rayHit(st.x, st.y, st.z, sx, dy, sz, seg);
        const ex = st.x + sx * h.along;
        const ey = st.y + dy * h.along;
        const ez = st.z + sz * h.along;
        this.ctx.flash?.(level === 0 ? 'SHURI' : level === 1 ? 'SHURI2' : 'SHURI3', p.id, st.x, st.z, ex, ez, st.y, ey);
        const arrive = st.at + h.along / SHURIKEN_FX.speed;
        if (h.b) {
          const b = h.b;
          const r = roll();
          const dmg = r.dmg * (level === 0 ? 1 : SHURIKEN_FX.mul) * mul;
          const weapon = main && level === 0;
          this.specials.schedule(arrive, (tt) => this.starHit(p, b, dmg, r.dmg * mul, r.crit, st.x, st.z, weapon, tt));
          continue;
        }
        if (h.along < seg - 0.05 || level >= fans) continue; // hit a wall / out of range
        const k = level === 0 ? split : 2;
        for (let i = 0; i < k; i++) next.push({ x: ex, y: ey, z: ez, yaw: st.yaw + (i - (k - 1) / 2) * (SHURIKEN_FX.spread / Math.max(1, k - 1)) * 2, at: arrive });
      }
      starts = next;
      left -= seg;
    }
  }

  /** A star lands: it sticks (a mark); enough marks blow as a Bạo Phù. */
  private starHit(p: GamePlayer, b: MonsterBrain, dmg: number, base: number, crit: boolean, fromX: number, fromZ: number, weapon: boolean, t: number): void {
    if (b.m.state === 'DIE') return;
    this.damage(b, dmg, p, t, { crit, fromX, fromZ, weapon });
    if (p.state.weaponTier < SHURIKEN_FX.burstTier || b.m.state === 'DIE') return;
    const mk = this.shuriMarks.get(b);
    const n = mk && mk.until > t ? mk.n + 1 : 1;
    if (n < SHURIKEN_FX.marks) {
      this.shuriMarks.set(b, { n, until: t + SHURIKEN_FX.markLife });
      return;
    }
    this.shuriMarks.delete(b);
    const { x, y, z } = b.m;
    this.ctx.flash?.('SHURI_BURST', p.id, x, z, x, z, y, SHURIKEN_FX.burstR);
    for (const o of this.alive()) {
      if (Math.hypot(o.m.x - x, o.m.z - z) > SHURIKEN_FX.burstR + this.radius(o) || Math.abs(o.m.y - y) > 3) continue;
      this.damage(o, base * SHURIKEN_FX.burstMul, p, t, { magic: true, fromX: x, fromZ: z });
    }
  }

  /** Phong Ma Thủ Lý Kiếm: a giant star flies out and back to you, cutting everything both ways. */
  private fuma(p: GamePlayer, yaw: number, roll: () => { dmg: number; crit: boolean }, t: number): void {
    const s = p.sim.state;
    const sx = s.x;
    const sz = s.z;
    const y = s.y + 1;
    const R = SHURIKEN_FX.fumaRange;
    const ex = sx + Math.sin(yaw) * R;
    const ez = sz + Math.cos(yaw) * R;
    this.ctx.flash?.('FUMA', p.id, sx, sz, ex, ez, y, y);
    const out = R / SHURIKEN_FX.fumaSpeed;
    const hitOut = new Set<MonsterBrain>();
    const hitBack = new Set<MonsterBrain>();
    const r = roll();
    const STEP = 0.08;
    const tick = (tt: number): void => {
      const age = tt - t;
      let px: number;
      let pz: number;
      let done = false;
      if (age <= out) {
        const f = age / out;
        px = sx + (ex - sx) * f;
        pz = sz + (ez - sz) * f;
      } else {
        // Back to wherever you are now.
        const me = p.sim.state;
        const dx = me.x - ex;
        const dz = me.z - ez;
        const d = Math.max(0.1, Math.hypot(dx, dz));
        const f = Math.min(1, ((age - out) * SHURIKEN_FX.fumaSpeed) / d);
        px = ex + dx * f;
        pz = ez + dz * f;
        done = f >= 1 || age > out * 3;
      }
      const set = age <= out ? hitOut : hitBack;
      for (const b of this.alive()) {
        if (set.has(b) || Math.abs(b.m.y - y) > 3.5) continue;
        if (Math.hypot(b.m.x - px, b.m.z - pz) > SHURIKEN_FX.fumaWidth + this.radius(b)) continue;
        set.add(b);
        this.damage(b, r.dmg * SHURIKEN_FX.fumaMul, p, tt, { crit: r.crit, fromX: px, fromZ: pz });
      }
      if (!done) this.specials.schedule(tt + STEP, tick);
    };
    this.specials.schedule(t + STEP, tick);
  }

  /** Vạn Ảnh Phi Tiêu (Pháp Tướng): leap up, a ring of stars rains down around you. */
  private starRain(p: GamePlayer, roll: () => { dmg: number; crit: boolean }, t: number): void {
    const s = p.sim.state;
    s.vy = SHURIKEN_FX.rainLift;
    s.grounded = false;
    this.specials.schedule(t + SHURIKEN_FX.rainDelay, (tt) => {
      const me = p.sim.state;
      const cx = me.x;
      const cz = me.z;
      this.ctx.flash?.('SHURI_RAIN', p.id, cx, cz, cx, cz, me.y + 1, SHURIKEN_FX.rainR);
      const r = roll();
      // The stars take their time to fall.
      this.specials.schedule(tt + SHURIKEN_FX.rainFall, (t2) => {
        for (const b of this.alive()) {
          if (Math.hypot(b.m.x - cx, b.m.z - cz) > SHURIKEN_FX.rainR + this.radius(b)) continue;
          this.damage(b, r.dmg * SHURIKEN_FX.rainMul, p, t2, { crit: r.crit, fromX: cx, fromZ: cz });
        }
      });
    });
  }

  /** Ảnh Phân Thân: the shadow ninjas keep to your sides. */
  private updateNinjaClones(t: number): void {
    for (const [id, c] of this.ninjaClones) {
      if (t >= c.until || c.p.state.weapon !== 'SHURIKEN') {
        for (const e of c.effects) e.until = Math.min(e.until, t);
        this.ninjaClones.delete(id);
        continue;
      }
      const s = c.p.sim.state;
      c.effects.forEach((e, k) => {
        const side = (k === 0 ? -1 : 1) * SHURIKEN_FX.cloneSide;
        e.x = s.x + Math.cos(s.yaw) * side - Math.sin(s.yaw) * 0.4;
        e.z = s.z - Math.sin(s.yaw) * side - Math.cos(s.yaw) * 0.4;
        e.y = s.y;
        e.yaw = s.yaw;
      });
    }
  }

  /** Bát Môn Độn Giáp: punches open gates; gate 4+ throws giant fists; gate 8 is one huge punch. */
  private eightGates(p: GamePlayer, w: { damage: number; range: number; arc: number; cooldown: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, pitch: number, t: number): void {
    const s = p.sim.state;
    const g = this.gates.get(p.id) ?? { level: 0, hits: 0, last: 0 };
    const gate = g.level;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const mul = 1 + GATES_FX.damage * gate;
    // Faster punches with each gate open.
    this.attackReady.set(p.id, t + w.cooldown * (1 - GATES_FX.speed * gate));
    if (gate >= GATES_FX.max) {
      // Tử môn holds while you keep punching (updateGates lets go after tuHold s of rest);
      // every tuEvery-th punch a giant fist also drops out of the sky in front (lands finalFall s later).
      g.last = t;
      const n = (this.legendCount.get(`${p.id}:tu`) ?? 0) + 1;
      this.legendCount.set(`${p.id}:tu`, n);
      if (n % GATES_FX.tuEvery === 0) {
        const cx = s.x + fx * 2.5;
        const cz = s.z + fz * 2.5;
        this.ctx.flash?.('QUYEN', p.id, s.x, s.z, cx, cz, 9, GATES_FX.finalRadius);
        this.skyDrops.push({ p, x: cx, z: cz, fromX: s.x, fromZ: s.z, radius: GATES_FX.finalRadius, mul: GATES_FX.finalMul * mul, knock: 6, roll, at: t + GATES_FX.finalFall });
      }
    }
    // A punch (its own effect: knuckle flash, shock ring, speed lines).
    this.ctx.flash?.('PUNCH', p.id, s.x, s.z, s.x + fx * w.range, s.z + fz * w.range, s.y + 1, gate);
    // …and a line of light from the fist, tilted left / right in turn (a flurry of crossing beams).
    // (From Truyền thuyết the two small beams are gone: every punch throws the giant fist instead.)
    const legendFist = p.state.weaponTier >= ULT_TIER;
    if (!legendFist) {
      const n = (this.legendCount.get(`${p.id}:beam`) ?? 0) + 1;
      this.legendCount.set(`${p.id}:beam`, n);
      const a = yaw + (n % 2 === 0 ? GATES_BEAM.tilt : -GATES_BEAM.tilt);
      const lx = Math.sin(a);
      const lz = Math.cos(a);
      const len = this.wallT(s.x, s.y + 1, s.z, lx, 0, lz, GATES_BEAM.len + GATES_BEAM.perGate * gate);
      this.ctx.flash?.('LIGHT_BEAM', p.id, s.x + lx * 0.6, s.z + lz * 0.6, s.x + lx * len, s.z + lz * len, s.y + 1.1, gate);
      for (const b of this.alive()) {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const along = dx * lx + dz * lz;
        if (along < 0.5 || along > len + this.radius(b) || Math.abs(dx * lz - dz * lx) > GATES_BEAM.width + this.radius(b)) continue;
        if (Math.abs(this.centerY(b) - (s.y + 1)) > 2 + this.radius(b)) continue;
        const r = roll();
        this.damage(b, r.dmg * mul * GATES_BEAM.mul, p, t, { crit: r.crit, magic: true });
      }
    }
    let landed = false;
    for (const b of this.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > w.range + this.radius(b)) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
      if (d > this.radius(b) && ang > w.arc) continue;
      if (Math.abs(this.centerY(b) - (s.y + 0.9)) > 1.6 + this.radius(b) * 0.5 || !this.los(s.x, s.y + 0.9, s.z, b.m.x, Math.min(this.centerY(b), s.y + 1.5), b.m.z)) continue;
      const r = roll();
      this.damage(b, r.dmg * mul, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: !landed });
      landed = true;
    }
    // Giant fist projection (gate `fistAt` and up; from Truyền thuyết every punch, and a bigger one): a line of force straight ahead.
    if (legendFist || gate >= GATES_FX.fistAt) {
      const len = fistReach(gate, p.state.weaponTier);
      const width = legendFist ? GATES_FX.fistWidthLegend : GATES_FX.fistWidth;
      let fistHit = false;
      // The fist flies along the aim, up or down (so it reaches bats and the dragon too).
      const ap = Math.max(-1.2, Math.min(1.4, Number.isFinite(pitch) ? pitch : 0));
      const cp = Math.cos(ap);
      const ox = s.x;
      const oy = s.y + 1;
      const oz = s.z;
      const ddx = fx * cp;
      const ddy = Math.sin(ap);
      const ddz = fz * cp;
      // y1 = gate + the pitch squeezed into the fraction (client: floor → gate, fraction → aim angle).
      const packed = gate + (ap + 1.2) / 2.7;
      this.ctx.flash?.('QUYEN', p.id, s.x, s.z, s.x + ddx * len, s.z + ddz * len, packed, width);
      for (const b of this.alive()) {
        const vx = b.m.x - ox;
        const vy = this.lineY(b, ox, oy, oz, ddx, ddy, ddz) - oy;
        const vz = b.m.z - oz;
        const along = vx * ddx + vy * ddy + vz * ddz;
        if (along < 0 || along > len + this.radius(b)) continue;
        if (Math.hypot(vx - ddx * along, vy - ddy * along, vz - ddz * along) > width + this.radius(b)) continue;
        const r = roll();
        this.damage(b, r.dmg * mul * GATES_FX.fistMul, p, t, { crit: r.crit, magic: true });
        fistHit = true;
      }
      // (From Truyền thuyết the fist comes with every punch, so only one that hits something counts.)
      if (!legendFist || fistHit) landed = true;
    }
    // Only punches that land open gates.
    if (!landed) return;
    const per = p.state.weaponTier >= ULT_TIER ? GATES_FX.hitsPerGateLegend : GATES_FX.hitsPerGate;
    g.hits++;
    g.last = t;
    if (g.hits >= per) {
      g.hits = 0;
      g.level = Math.min(GATES_FX.max, g.level + 1);
      this.gates.set(p.id, g);
      this.gateChanged(p, t);
      this.ctx.flash?.('GATE', p.id, s.x, s.z, s.x, s.z, g.level, 0);
    }
    this.gates.set(p.id, g);
  }

  /** Katana (sword-energy waves) and Kiếm Dài (giant phantom sword). */
  private bladeWeapon(p: GamePlayer, special: 'KATANA' | 'GREATSWORD', w: { damage: number; range: number; arc: number }, roll: () => { dmg: number; crit: boolean }, yaw: number, t: number): void {
    const s = p.sim.state;
    const tier = p.state.weaponTier;
    const chest = s.y + 0.9;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // The cut itself.
    this.ctx.flash?.('SLASH', p.id, s.x, s.z, s.x + fx * w.range, s.z + fz * w.range);
    let first = true;
    for (const b of this.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > w.range + this.radius(b)) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
      if (d > this.radius(b) && ang > w.arc) continue;
      if (Math.abs(this.centerY(b) - chest) > 1.6 + this.radius(b) * 0.5 || !this.los(s.x, chest, s.z, b.m.x, Math.min(this.centerY(b), s.y + 1.5), b.m.z)) continue;
      const r = roll();
      this.damage(b, r.dmg, p, t, { crit: r.crit, fromX: s.x, fromZ: s.z, weapon: first });
      first = false;
    }
    // A line of force from the player: everything within `width` of it, up to `len` (stops at walls).
    const line = (a: number, len: number, width: number, mul: number, stun: number, knock = 0): number => {
      const lx = Math.sin(a);
      const lz = Math.cos(a);
      const reach = this.wallT(s.x, chest, s.z, lx, 0, lz, len);
      for (const b of this.alive()) {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const along = dx * lx + dz * lz;
        if (along < 0 || along > reach + this.radius(b) || Math.abs(dx * lz - dz * lx) > width + this.radius(b)) continue;
        if (Math.abs(this.centerY(b) - chest) > 2 + this.radius(b)) continue;
        const r = roll();
        this.damage(b, r.dmg * mul, p, t, { crit: r.crit, magic: true });
        if (stun > 0) b.stunUntil = Math.max(b.stunUntil, t + stun * (isBoss(b.m.kind) ? 0.3 : 1));
        if (knock > 0 && !isBoss(b.m.kind)) {
          b.m.x += lx * knock;
          b.m.z += lz * knock;
        }
      }
      return reach;
    };
    if (special === 'KATANA') {
      // Kiếm khí: blades of sword energy fly far.
      const waves = tier >= ULT_TIER ? 3 : 1;
      const len = KATANA_FX.range + KATANA_FX.rangePerTier * tier;
      for (let k = 0; k < waves; k++) {
        const a = yaw + (k - (waves - 1) / 2) * KATANA_FX.fan;
        const reach = line(a, len, KATANA_FX.width, KATANA_FX.mul, 0, KATANA_FX.knock);
        this.ctx.flash?.('ESLASH', p.id, s.x, s.z, s.x + Math.sin(a) * reach, s.z + Math.cos(a) * reach, -1, 2 + tier * 0.2);
      }
      // Thập Tự Trảm (Truyền thuyết): every few cuts, two great blades of light cross ahead.
      if (tier >= ULT_TIER) {
        const n = (this.legendCount.get(`${p.id}:cross`) ?? 0) + 1;
        this.legendCount.set(`${p.id}:cross`, n);
        if (n % CROSS_SLASH.every === 0) {
          const cx = s.x + fx * CROSS_SLASH.at;
          const cz = s.z + fz * CROSS_SLASH.at;
          this.ctx.flash?.('CROSS_SLASH', p.id, cx, cz, cx + fx, cz + fz, chest, CROSS_SLASH.half);
          // The X cuts once now and then every `tick` s for as long as it hangs there.
          const cut = (mul: number, tt: number): void => {
            const struck = new Set<MonsterBrain>();
            for (const a of [yaw + Math.PI / 4, yaw - Math.PI / 4]) {
              const lx = Math.sin(a);
              const lz = Math.cos(a);
              for (const b of this.alive()) {
                const dx = b.m.x - cx;
                const dz = b.m.z - cz;
                if (Math.abs(dx * lx + dz * lz) > CROSS_SLASH.half + this.radius(b) || Math.abs(dx * lz - dz * lx) > CROSS_SLASH.width + this.radius(b)) continue;
                if (struck.has(b)) continue;
                struck.add(b);
                const r = roll();
                this.damage(b, r.dmg * mul, p, tt, { crit: r.crit, magic: true });
              }
            }
          };
          cut(CROSS_SLASH.mul, t);
          for (let k = 1; k * CROSS_SLASH.tick <= CROSS_SLASH.hold + 1e-6; k++) this.specials.schedule(t + k * CROSS_SLASH.tick, (tt) => cut(CROSS_SLASH.tickMul, tt));
        }
      }
      return;
    }
    // Kiếm Dài: alternate sideways / overhead; the phantom giant sword repeats the cut.
    const n = (this.swordCount.get(p.id) ?? 0) + 1;
    this.swordCount.set(p.id, n);
    const overhead = n % 2 === 0;
    if (tier < ULT_TIER && n % GREATSWORD_FX.every !== 0) return;
    if (overhead) {
      const len = GREATSWORD_FX.lineLen + GREATSWORD_FX.linePerTier * tier;
      const reach = line(yaw, len, GREATSWORD_FX.lineWidth, GREATSWORD_FX.lineMul, GREATSWORD_FX.stun);
      this.ctx.flash?.('GIANT_SWORD', p.id, s.x, s.z, s.x + fx * reach, s.z + fz * reach, 1, reach);
    } else {
      const r = GREATSWORD_FX.arcRadius + GREATSWORD_FX.arcPerTier * tier;
      this.ctx.flash?.('GIANT_SWORD', p.id, s.x, s.z, s.x + fx * r, s.z + fz * r, 0, r);
      for (const b of this.alive()) {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d > r + this.radius(b)) continue;
        const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
        if (d > this.radius(b) && ang > GREATSWORD_FX.arcHalf) continue;
        if (Math.abs(this.centerY(b) - chest) > 2.5 + this.radius(b)) continue;
        const rr = roll();
        this.damage(b, rr.dmg * GREATSWORD_FX.arcMul, p, t, { crit: rr.crit, magic: true });
        if (!isBoss(b.m.kind)) {
          b.m.x += (dx / (d || 1)) * 1.2;
          b.m.z += (dz / (d || 1)) * 1.2;
        }
      }
    }
  }

  /** Bát Môn: a leap (double jump, 5+ gates) lands with a shockwave. */
  private updateLeaps(active: readonly GamePlayer[], t: number): void {
    for (const p of active) {
      const s = p.sim.state;
      let gate = this.gates.get(p.id)?.level ?? 0;
      // Truyền thuyết keeps its floor of gates open from the very start.
      const floor = this.gateFloor(p);
      if (floor > 0 && gate < floor) {
        const g = this.gates.get(p.id) ?? { level: 0, hits: 0, last: t };
        g.level = floor;
        this.gates.set(p.id, g);
        this.gateChanged(p, t);
        this.ctx.flash?.('GATE', p.id, s.x, s.z, s.x, s.z, floor, 0);
        gate = floor;
      }
      // (Not a schema field — the player state is full. The movement step reads this plain property; the client sets the same one.)
      (p.state as { gate?: number }).gate = gate;
      // On foot: speed from the weapon tier and open gates (kept current as weapons change).
      if (!p.state.mount) {
        const want = this.footSpeed(p);
        if (Math.abs(p.state.moveMul - want) > 1e-4) p.state.moveMul = want;
      }
      if (!s.grounded) {
        if ((s.airJumps ?? 0) > 0 && p.state.weapon === 'BATMON' && p.state.weaponTier >= LEAP_TIER && !p.state.mount) this.leaping.add(p.id);
        continue;
      }
      if (!this.leaping.delete(p.id)) continue;
      const r = 3 + gate * 0.25;
      this.ctx.flash?.('BULL_STOMP', p.id, s.x, s.z, s.x, s.z, s.y, r);
      const w = weaponStats('BATMON', p.state.weaponTier, parsePerks(p.state.perks));
      for (const b of this.alive()) {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d > r + this.radius(b) || Math.abs(b.m.y - s.y) > 2.5) continue;
        this.damage(b, w.damage * (1 + GATES_FX.damage * gate) * 2, p, t, { magic: true });
        if (!isBoss(b.m.kind)) {
          b.m.x += (dx / (d || 1)) * 1.5;
          b.m.z += (dz / (d || 1)) * 1.5;
          b.stunUntil = Math.max(b.stunUntil, t + 0.5);
        }
      }
    }
  }

  /** A boss weapon into the bag: a full bag sells its cheapest weapon (never the one in hand) to make room. */
  private giveRelicWeapon(p: GamePlayer, weapon: WeaponId, tier: number): void {
    const bag = parseShop(p.state.bag).filter((x) => x !== null);
    if (bag.length >= BAG_SIZE && !bag.some((b) => b.weapon === weapon)) {
      const spare = bag.filter((b) => b.weapon !== p.state.weapon).sort((a, b) => weaponPrice(a.weapon, a.tier) - weaponPrice(b.weapon, b.tier))[0];
      if (spare) {
        p.state.gold = Math.min(65535, p.state.gold + Math.floor(weaponPrice(spare.weapon, spare.tier) * GOLD.sellFrac));
        p.state.bag = bag.filter((b) => b !== spare).map(formatBagEntry).join(',');
      }
    }
    this.giveWeapon(p, weapon, tier, false);
  }

  /**
   * Quái kẹt: a walker that has not got anywhere for STUCK_SECONDS (snagged on terrain, a corner)
   * is put back in front of the gate it is after, so a wave can always be finished.
   */
  private unstick(t: number): void {
    if (t < this.stuckCheckAt) return;
    this.stuckCheckAt = t + STUCK_CHECK;
    for (const b of this.alive()) {
      const m = b.m;
      const was = this.stuckAt.get(b);
      if (!was || Math.hypot(m.x - was.x, m.z - was.z) > 1 || m.state !== 'WALK' || isBoss(m.kind) || MONSTERS[m.kind as MonsterKind].fly > 0 || t < b.stunUntil) {
        this.stuckAt.set(b, { x: m.x, z: m.z, since: t });
        continue;
      }
      if (t - was.since < STUCK_SECONDS) continue;
      const g = gatePoint(b.side, this.radius(b) + 1.5);
      m.x = g.x;
      m.z = g.z;
      m.y = 0;
      b.inside = false;
      this.stuckAt.set(b, { x: m.x, z: m.z, since: t });
      this.ctx.flash?.('POP', '', g.x, g.z, g.x, g.z, 0, 1.2);
    }
  }

  /**
   * Sân thử Thủ Thành: a test command from player `id` — "weapon:KATANA:3", "perk:CRIT:3",
   * "element:FIRE:5", "class:INFERNO", "armor:3", "guard:C", "acc:WINGS", "mount:DRAGON:3",
   * "spawn:DARK_LORD:1", "clear", "wave:6", "god", "gold".
   */
  handleSandbox(id: string, cmd: string): void {
    const p = this.player(id);
    if (!this.sandbox || !p) return;
    const [what = '', a = '', b = ''] = cmd.split(':');
    const st = p.state;
    const t = this.elapsed;
    const n = Number(b);
    switch (what) {
      case 'weapon': {
        if (!isWeaponId(a) || a === 'FIST') return;
        // Exactly this tier (also lower than the one owned).
        st.bag = parseShop(st.bag).filter((e) => e && e.weapon !== a).map((e) => formatBagEntry(e!)).join(',');
        this.giveWeapon(p, a, Math.max(0, Math.min(MAX_TIER, Number.isFinite(n) ? n : 0)), true);
        return;
      }
      case 'perk': {
        if (!isPerkId(a) || !Number.isFinite(n)) return;
        const perks = parsePerks(st.perks);
        if (n <= 0) delete perks[a];
        else perks[a] = Math.min(PERK_MAX, n);
        st.perks = formatPerks(perks);
        return;
      }
      case 'element': {
        if (!isElementId(a)) return;
        st.element = a;
        st.elementLevel = Math.max(1, Math.min(ELEMENT_MAX_LEVEL, Number.isFinite(n) && n > 0 ? n : 1));
        return;
      }
      case 'class':
        if (isClassId(a)) this.awaken(p, a);
        return;
      case 'armor': {
        const kit = parseKit(st.kit);
        kit.armor = Math.max(0, Math.min(ARMOR.length, Number(a) || 0));
        st.kit = formatKit(kit);
        st.hp = this.maxHp(p);
        return;
      }
      case 'guard': {
        const kit = parseKit(st.kit);
        kit.guard = isGuardId(a) ? a : '';
        st.kit = formatKit(kit);
        return;
      }
      case 'acc': {
        const kit = parseKit(st.kit);
        kit.acc = isAccessoryId(a) ? a : '';
        st.kit = formatKit(kit);
        return;
      }
      case 'mount': {
        if (!isMountId(a)) return;
        const levels = parseMountLevels(st.mounts);
        levels[a] = Math.max(1, Math.min(MOUNT_MAX_LEVEL, Number.isFinite(n) && n > 0 ? n : 1));
        st.mounts = formatMounts(levels);
        this.mountHpLeft.delete(`${p.id}:${a}`);
        this.ride(p, a);
        return;
      }
      case 'spawn': {
        if (!(a in MONSTERS)) return;
        const s = p.sim.state;
        const count = Math.max(1, Math.min(20, Number.isFinite(n) && n > 0 ? n : 1));
        const fx = Math.sin(s.yaw);
        const fz = Math.cos(s.yaw);
        for (let k = 0; k < count; k++) {
          const at = { x: s.x + fx * 8 + (this.ctx.rng() - 0.5) * 4, z: s.z + fz * 8 + (this.ctx.rng() - 0.5) * 4 };
          this.spawn(a as MonsterKind, t, 1 + this.state.wave * 0.1, sideOf(at.x, at.z), at);
        }
        return;
      }
      case 'clear':
        for (const m of this.alive()) this.kill(m, t);
        this.pending.length = 0;
        return;
      case 'wave': {
        const w = Math.max(1, Math.min(this.waves, Number(a) || 1));
        for (const m of this.alive()) this.kill(m, t);
        this.pending.length = 0;
        this.mode = 'BREAK';
        this.state.wave = w - 1;
        this.state.breakUntil = t;
        this.sandboxGo = true;
        for (const o of this.ctx.players) {
          o.state.perkOffer = '';
          o.state.classOffer = '';
        }
        return;
      }
      case 'god':
        if (this.god.has(p.id)) this.god.delete(p.id);
        else this.god.add(p.id);
        st.hp = this.maxHp(p);
        st.downed = false;
        return;
      case 'gold':
        st.gold = Math.min(65535, st.gold + 5000);
        return;
    }
  }

  /** Sân thử: can this player be hurt? (for the panel) */
  isGod(id: string): boolean {
    return this.god.has(id);
  }

  /** Gems set in the weapons of a bag (Thức Tỉnh requirements). */
  private bagGems(st: { bag: string }): string[] {
    return parseShop(st.bag).map((e) => e?.gem ?? '').filter(Boolean);
  }

  /** Bát Môn: any gate open — immune to every status. */
  immune(p: GamePlayer): boolean {
    return (this.gates.get(p.id)?.level ?? 0) > 0;
  }

  /** On-foot speed: the shield slows, each weapon tier and each open gate speeds up. */
  private footSpeed(p: GamePlayer): number {
    const g = parseKit(p.state.kit).guard;
    const level = this.gates.get(p.id)?.level ?? 0;
    const base = (g ? 1 - GUARDS[g].slow : 1) * (1 + TIER_SPEED * (p.state.weaponTier || 0) + GATES_SPEED * level) * this.relics.speedMul(p, this.elapsed);
    // Tử môn: the fastest thing in the castle (even a shield cannot slow it below any mount).
    return level >= GATES_FX.max ? Math.max(base, GATES_FX.tuSpeed) : base;
  }

  /** A gate opened or closed: new speed, and statuses already on you are shaken off. */
  private gateChanged(p: GamePlayer, t: number): void {
    if (!p.state.mount) p.state.moveMul = this.footSpeed(p);
    if (this.immune(p) && !p.state.downed && p.state.stunUntil > t) p.state.stunUntil = t;
    if (this.immune(p)) this.specials.cleanse(p);
  }

  /** Bát Môn from Truyền thuyết: this many gates stay open at all times (0 for everyone else). */
  private gateFloor(p: GamePlayer): number {
    return p.state.weapon === 'BATMON' && p.state.weaponTier >= ULT_TIER && !p.state.downed ? GATES_FX.legendFloor : 0;
  }

  /** Bát Môn: gates close one by one when the punching stops. */
  private updateGates(t: number): void {
    for (const [id, g] of this.gates) {
      if (g.level >= GATES_FX.max) {
        // Tử môn: only a real rest (tuHold s without a punch) sends everything back to normal.
        if (t - g.last < GATES_FX.tuHold) continue;
        const q = this.player(id);
        g.level = q ? this.gateFloor(q) : 0; // (Truyền thuyết rests at its floor)
        g.hits = 0;
        if (q) {
          this.gateChanged(q, t);
          this.ctx.flash?.('GATE', q.id, q.sim.state.x, q.sim.state.z, q.sim.state.x, q.sim.state.z, g.level, 0);
        }
        continue;
      }
      const floor = this.player(id) ? this.gateFloor(this.player(id)!) : 0;
      if (g.level <= floor || t - g.last < GATES_FX.decayAfter) continue;
      g.level--;
      g.hits = 0;
      g.last = t - GATES_FX.decayAfter + 1; // the next one a second later
      const p = this.player(id);
      if (p) this.gateChanged(p, t);
      if (p) this.ctx.flash?.('GATE', p.id, p.sim.state.x, p.sim.state.z, p.sim.state.x, p.sim.state.z, g.level, 0);
    }
  }

  /** Icy patches slow, seal rings bind and burn. */
  private updateLegendZones(dt: number, t: number): void {
    for (let i = this.iceFields.length - 1; i >= 0; i--) {
      const f = this.iceFields[i]!;
      if (t >= f.until) {
        this.iceFields.splice(i, 1);
        continue;
      }
      for (const b of this.alive()) {
        if (MONSTERS[b.m.kind as MonsterKind].fly || Math.hypot(b.m.x - f.x, b.m.z - f.z) > LEGEND.iceRadius + this.radius(b)) continue;
        b.frostMul = Math.min(b.frostMul || 1, 0.35);
        b.frostUntil = Math.max(b.frostUntil, t + 0.3);
      }
    }
    for (let i = this.sealRings.length - 1; i >= 0; i--) {
      const r = this.sealRings[i]!;
      if (t >= r.until) {
        this.sealRings.splice(i, 1);
        continue;
      }
      for (const b of this.alive()) {
        if (Math.hypot(b.m.x - r.x, b.m.z - r.z) > r.r + this.radius(b)) continue;
        if (!isBoss(b.m.kind)) b.stunUntil = Math.max(b.stunUntil, t + 0.25);
        this.damage(b, r.dmg * dt, r.p, t, { magic: true });
      }
    }
  }

  /** Something giant from the sky lands (Tử môn's fist, Vạn Kiếm Quy Tông's sword). */
  private updateSkyDrops(t: number): void {
    for (let i = this.skyDrops.length - 1; i >= 0; i--) {
      const f = this.skyDrops[i]!;
      if (t < f.at) continue;
      this.skyDrops.splice(i, 1);
      let first = true;
      for (const b of this.alive()) {
        if (Math.hypot(b.m.x - f.x, b.m.z - f.z) > f.radius + this.radius(b)) continue;
        const r = f.roll();
        this.damage(b, r.dmg * f.mul, f.p, t, { crit: r.crit, fromX: f.fromX, fromZ: f.fromZ, weapon: first, pierceArmor: true });
        first = false;
        if (!isBoss(b.m.kind)) {
          // Thrown out from where it struck.
          const dx = b.m.x - f.x;
          const dz = b.m.z - f.z;
          const d = Math.hypot(dx, dz) || 1;
          b.m.x += (dx / d) * f.knock;
          b.m.z += (dz / d) * f.knock;
          b.stunUntil = Math.max(b.stunUntil, t + 1);
        }
      }
    }
  }

  /** Phiên Thiên Ấn landing. */
  private updateSeals(t: number): void {
    for (let i = this.seals.length - 1; i >= 0; i--) {
      const sl = this.seals[i]!;
      if (t < sl.at) continue;
      this.seals.splice(i, 1);
      this.ctx.flash?.('QUAKE', sl.p.id, sl.x, sl.z);
      // Phong Ấn (Truyền thuyết): a binding ring stays where it fell.
      if (sl.p.state.weaponTier >= ULT_TIER) {
        this.sealRings.push({ p: sl.p, x: sl.x, z: sl.z, r: sl.radius, dmg: sl.dmg * LEGEND.sealRingDps, until: t + LEGEND.sealRingSeconds });
        const e = this.ctx.spawnEffect?.('KET_GIOI', sl.p.id, sl.x, sl.z, LEGEND.sealRingSeconds); // a cube of light drops over them
        if (e) e.y2 = sl.radius;
      }
      let first = true;
      for (const b of this.alive()) {
        const d = Math.hypot(b.m.x - sl.x, b.m.z - sl.z) - this.radius(b);
        if (d > sl.radius * SEAL_FX.shock || Math.abs(b.m.y - sl.y) > 3) continue;
        if (d <= sl.radius) {
          // Crushed under the seal.
          this.damage(b, sl.dmg, sl.p, t, { crit: sl.crit, weapon: first, pierceArmor: true });
          first = false;
          b.stunUntil = Math.max(b.stunUntil, t + SEAL_FX.stun * (isBoss(b.m.kind) ? 0.3 : 1));
        } else {
          // The shockwave around it.
          this.damage(b, sl.dmg * SEAL_FX.shockMul, sl.p, t, { magic: true });
          if (!isBoss(b.m.kind)) {
            const dx = b.m.x - sl.x;
            const dz = b.m.z - sl.z;
            const dd = Math.hypot(dx, dz) || 1;
            b.m.x += (dx / dd) * 1.5;
            b.m.z += (dz / dd) * 1.5;
          }
        }
      }
    }
  }

  /** Móc câu: the first ledge along the aim; the player is reeled up onto its top. */
  handleHook(id: string, t: number, aimYaw: number, aimPitch: number): void {
    const p = this.player(id);
    if (!p || p.state.roundState !== 'ACTIVE' || p.state.downed || t < (this.hookReady.get(id) ?? 0) || t < p.state.stunUntil) return;
    const s = p.sim.state;
    const ox = s.x;
    const oy = s.y + 1.2;
    const oz = s.z;
    const cp = Math.cos(aimPitch);
    const dx = Math.sin(aimYaw) * cp;
    const dy = Math.sin(aimPitch);
    const dz = Math.cos(aimYaw) * cp;
    let best: number = HOOK.range;
    let anchor: { x: number; y: number; z: number } | null = null;
    for (const b of this.ledges) {
      if (b.top < s.y + 0.6) continue; // only ledges above you
      const hit = rayBox(ox, oy, oz, dx, dy, dz, b);
      if (hit === null || hit >= best) continue;
      best = hit;
      const hx = ox + dx * hit;
      const hz = oz + dz * hit;
      anchor = {
        x: Math.max(b.minX + 0.45, Math.min(b.maxX - 0.45, hx)),
        y: b.top,
        z: Math.max(b.minZ + 0.45, Math.min(b.maxZ - 0.45, hz)),
      };
    }
    // Cự Nhân: hook onto its body and climb to its nape.
    for (const b of this.alive()) {
      if (b.m.kind !== 'COLOSSUS' && b.m.kind !== 'TITAN_L') continue;
      const ay = this.aimY(b, ox, oy, oz, dx, dy, dz);
      const vx = b.m.x - ox;
      const vy = ay - oy;
      const vz = b.m.z - oz;
      const along = vx * dx + vy * dy + vz * dz;
      if (along < 0 || along > HOOK.range + 6 || along >= best + 0.5) continue;
      if (Math.hypot(vx - dx * along, vy - dy * along, vz - dz * along) > this.radius(b) + 0.8) continue;
      const n = this.napePoint(b);
      const fly = Math.min(1.4, Math.hypot(n.x - s.x, n.y - s.y, n.z - s.z) / 24 + 0.15);
      this.clings.set(id, { b, until: t + fly + COLOSSUS.clingSeconds });
      this.updateClings(t);
      p.state.hookUntil = t + fly;
      this.hookReady.set(id, t + HOOK.cooldown);
      this.ctx.flash?.('HOOK', id, ox, oz, n.x, n.z, oy, n.y);
      return;
    }
    this.hookReady.set(id, t + (anchor ? HOOK.cooldown : 0.6));
    if (!anchor) {
      const miss = HOOK.range * 0.6;
      this.ctx.flash?.('HOOK', id, ox, oz, ox + dx * miss, oz + dz * miss, oy, oy + dy * miss);
      return;
    }
    const dist = Math.hypot(anchor.x - s.x, anchor.y - s.y, anchor.z - s.z);
    p.state.hookX = anchor.x;
    p.state.hookY = anchor.y;
    p.state.hookZ = anchor.z;
    p.state.hookUntil = t + Math.min(HOOK.maxSeconds, dist / 24 + 0.12);
    this.ctx.flash?.('HOOK', id, ox, oz, anchor.x, anchor.z, oy, anchor.y + 0.3);
  }

  /** Elements in Thủ Thành hit monsters instead of other players. */
  elementCast(element: string, casterId: string, x: number, z: number, t: number, rawX?: number, rawZ?: number): boolean | number | undefined {
    const p = this.player(casterId);
    if (!p) return false;
    // Every element has 5 levels here (Elements.ts).
    return this.elements.cast(element, p, x, z, t, rawX ?? x, rawZ ?? z);
  }

  /** Bots aim elements at the most urgent monster (closest to the castle). */
  elementTarget(botId: string): { x: number; z: number } | null {
    const bot = this.player(botId);
    const alive = this.alive();
    if (!bot || alive.length === 0) return null;
    const s = bot.sim.state;
    const score = (b: MonsterBrain) => -Math.hypot(b.m.x, b.m.z) - Math.hypot(b.m.x - s.x, b.m.z - s.z) * 0.5;
    const best = alive.reduce((a, b) => (score(b) > score(a) ? b : a));
    return { x: best.m.x, z: best.m.z };
  }

  /**
   * Nguyên tố is chosen once: free before wave 1, afterwards only with a Đá Chuyển Hóa (right away,
   * even mid-wave; the pick stays open until used). Picking another element costs a level.
   */
  allowElementPick(id?: string): boolean {
    const p = id ? this.player(id) : undefined;
    if (p?.state.elementRepick === true) return true;
    return this.mode === 'BREAK' && this.state.wave === 0;
  }

  onElementPicked(id: string, from: string, to: string): void {
    const p = this.player(id);
    if (!p || this.state.wave === 0 || !p.state.elementRepick) return;
    p.state.elementRepick = false;
    if (from !== '' && from !== to) p.state.elementLevel = Math.max(1, (p.state.elementLevel || 1) - ELEMENT_SWAP_LEVEL_COST);
  }

  handlePick(id: string, choice: string): void {
    const p = this.player(id);
    if (p && isClassId(choice) && p.state.classOffer.split(',').includes(choice)) {
      this.awaken(p, choice);
      return;
    }
    // Not now: the class cards go away (all offered again next break); the weapon cards stay.
    if (p && choice === SKIP_CLASS && p.state.classOffer !== '') {
      p.state.classOffer = '';
      return;
    }
    if (!p || !isPerkId(choice) || !p.state.perkOffer.split(',').includes(choice)) return;
    this.applyPerk(p, choice);
    // A weapon card was the pick for this break: the class card (its alternative) goes too.
    p.state.perkOffer = '';
    p.state.classOffer = '';
  }

  /** Thức Tỉnh: every class this player can awaken now ("A,B"), all offered to choose from. */
  private classFor(p: GamePlayer): string {
    return classesReady(parsePerks(p.state.perks), p.state.elementLevel, PERK_MAX, this.bagGems(p.state)).join(',');
  }

  /** Thức Tỉnh: become `cls` (instead of this break's card). */
  private awaken(p: GamePlayer, cls: string): void {
    if (!isClassId(cls) || p.state.heroClass !== '') return;
    p.state.heroClass = cls;
    p.state.classOffer = '';
    p.state.perkOffer = '';
    p.state.skillReady = this.elapsed;
    this.ctx.flash?.('AWAKEN', p.id, p.sim.state.x, p.sim.state.z);
    this.banner(`★ ${p.state.nickname} THỨC TỈNH: ${CLASSES[cls].name.toUpperCase()}!`, this.elapsed, 3);
  }

  offerOf(id: string): PerkId[] {
    const p = this.player(id);
    return p ? p.state.perkOffer.split(',').filter(isPerkId) : [];
  }

  // --- tick ----------------------------------------------------------------------------------

  update(dt: number, t: number): void {
    this.elapsed = t;
    this.waveFlow(t);
    this.unstick(t);
    if (this.sandbox) {
      // Nothing can be lost on the test ground.
      for (let i = 0; i < 4; i++) if ((this.state.gates[i] ?? 0) < this.state.gateMax * 0.5) this.state.gates[i] = this.state.gateMax;
      if (this.state.keep < this.state.keepMax * 0.5) this.state.keep = this.state.keepMax;
    }
    // Tử thủ: the keep is about to fall — everyone fights harder.
    const stand = this.state.keep > 0 && this.state.keep < this.state.keepMax * LAST_STAND.at;
    if (stand && !this.state.lastStand) this.banner('⚠ TỬ THỦ! Cả đội +30% sát thương', t, 3);
    this.state.lastStand = stand;
    this.spawnPending(t);
    const active = this.ctx.players.filter((p) => p.state.roundState === 'ACTIVE');
    const standing = active.filter((p) => !p.state.downed);
    this.health(dt, t, active);
    this.hazards.updatePit(t, this.mode === 'WAVE');
    this.hazards.updateSharks(dt, t, this.moatPrey(active, t), this.sharkWave, this.cw.bridgeUp, (fx, fz, x, z) => this.ctx.flash?.('SHARK_LEAP', '', fx, fz, x, z));
    this.updateTornadoes(dt, t);
    this.classes.update(dt, t);
    this.updateClings(t);
    this.updateTurrets(t);
    this.updateEchoes(t);
    this.updateSeals(t);
    this.updateSkyDrops(t);
    this.updateTraps(t);
    this.pinFlight();
    this.updateNinjaClones(t);
    this.updateLegendZones(dt, t);
    this.updateSpheres(t);
    this.updateMills(t);
    this.updateGates(t);
    this.updateLeaps(active, t);
    this.relics.tick(dt, t);
    this.updateWinches(dt, t, standing);
    this.specials.tick(t, standing);
    this.updateFireballs(t, standing);
    this.elements.update(dt, t, standing);
    this.statusTick(dt, t);
    this.repairGates(dt, t, standing);
    this.updateShells(t);
    this.updateCoins(dt, t, standing);
    this.mountAttacks(t, standing);
    this.mountSkills.update(dt, t, standing);
    this.updateArrows(dt, t, standing);
    this.readElementField(t);
    for (const b of this.brains) {
      if (b.m.state === 'DIE') continue;
      if (t < b.stunUntil) {
        b.m.state = 'STUN';
        continue;
      }
      if (t < (b.fearUntil ?? 0)) this.flee(b, dt);
      else if (t < b.confusedUntil) this.wander(b, dt);
      else if (b.m.kind === 'THIEN_KIEP') this.kiep.update(b, standing, dt, t);
      else if (this.specials.update(b, standing, dt, t)) {
        // its own AI (Specials.ts)
      }
      else if (b.m.kind === 'DRAGON') this.dragon(b, standing, dt, t);
      else if (b.m.kind === 'MINOTAUR') this.minotaur(b, standing, dt, t);
      else if (b.m.kind === 'SLIME_KING') this.slimeKing(b, standing, dt, t);
      else if (b.m.kind === 'COLOSSUS') this.colossus(b, standing, dt, t);
      else if (b.m.kind === 'THIEN_DE') this.specials.thienDe(b, standing, dt, t);
      else if (b.m.kind === 'SPIDER_QUEEN' || b.m.kind === 'WOLF_KING' || b.m.kind === 'DARK_LORD') this.lords.update(b, standing, dt, t);
      else if (b.m.kind === 'ARCHER' || b.m.kind === 'MIMIC_SHOT') this.archer(b, standing, dt, t);
      else if (b.m.kind === 'BOMBER') this.bomber(b, dt, t);
      else this.walker(b, standing, dt, t);
      if (b.m.state === 'DIE') continue;
      if (!MONSTERS[b.m.kind as MonsterKind].fly && b.m.state !== 'BURROW') {
        this.confine(b);
        // Sàn sụp: walkers on a dropped tile fall (bosses are too big to fall).
        if (!isBoss(b.m.kind)) {
          const tile = pitTileAt(b.m.x, b.m.z);
          if (tile >= 0 && this.hazards.tileGone(tile)) this.kill(b, t);
        }
      }
    }
    this.pillarBlock();
    this.terrainBlock();
    this.separate();
    for (let i = this.brains.length - 1; i >= 0; i--) {
      const b = this.brains[i]!;
      if (b.m.state === 'DIE' && t >= b.removeAt) {
        this.brains.splice(i, 1);
        const idx = this.state.monsters.indexOf(b.m);
        if (idx >= 0) this.state.monsters.splice(idx, 1);
      }
    }
    this.pickups(standing, t);
    this.dropStalePending();
    for (const p of this.ctx.players) p.state.score = Math.floor(this.points.get(p.id) ?? 0);
  }

  /** Public for bots. */
  view(): {
    monsters: readonly Monster[];
    pickups: readonly WeaponPickup[];
    downed: ReadonlyArray<{ id: string; x: number; z: number }>;
    gates: readonly number[];
    sides: string;
  } {
    const downed = this.ctx.players.filter((p) => p.state.downed).map((p) => ({ id: p.id, x: p.sim.state.x, z: p.sim.state.z }));
    return { monsters: this.alive().map((b) => b.m), pickups: [...this.state.pickups], downed, gates: [...this.state.gates], sides: this.state.sides };
  }

  /** Monster centre height (bots aim their shots there). */
  aimHeight(m: Monster): number {
    const b = this.brains.find((x) => x.m === m);
    return b ? this.centerY(b) : m.y + 0.8;
  }

  getState(): CastleState {
    return this.state;
  }

  isFinished(): boolean {
    return this.cleared || this.state.keep <= 0 || this.ctx.players.every((p) => p.state.roundState !== 'ACTIVE');
  }

  finish(): RoundOutcome {
    const ranking = [...this.ctx.players].sort((a, b) => (this.points.get(b.id) ?? 0) - (this.points.get(a.id) ?? 0)).map((p) => p.id);
    const passed = new Set(ranking);
    if (ranking.length > 1) passed.delete(ranking[ranking.length - 1]!);
    const details = new Map<string, string>();
    const end = this.cleared
      ? ` · thủ thành thành công ${this.waves} đợt!`
      : this.state.keep <= 0
        ? ` · lâu đài thất thủ ở đợt ${this.state.wave}`
        : ` · tới đợt ${this.state.wave}/${this.waves}`;
    for (const p of this.ctx.players) {
      const downs = this.downs.get(p.id) ?? 0;
      details.set(p.id, `${Math.floor(this.points.get(p.id) ?? 0)} điểm · diệt ${this.kills.get(p.id) ?? 0} quái${downs ? ` · gục ${downs} lần` : ''}${end}`);
    }
    return { ranking, passed, details };
  }

  dispose(): void {
    for (const p of this.ctx.players) this.resetPlayer(p);
    this.ctx.match.castle = undefined;
  }

  // --- waves ---------------------------------------------------------------------------------

  private alive(): MonsterBrain[] {
    return this.brains.filter((b) => b.m.state !== 'DIE');
  }

  private player(id: string): GamePlayer | undefined {
    return this.ctx.players.find((pl) => pl.id === id);
  }

  /** Main attack directions: the weakest gate is the favourite target. */
  private pickSides(wave: number): number[] {
    const gates = [...this.state.gates];
    const order = [0, 1, 2, 3].sort((a, b) => (gates[a] ?? 0) - (gates[b] ?? 0) + (this.ctx.rng() - 0.5) * 20);
    const first = this.ctx.rng() < 0.6 ? order[0]! : Math.floor(this.ctx.rng() * 4);
    if (wave < 3) return [first];
    let second = Math.floor(this.ctx.rng() * 4);
    if (second === first) second = (second + 1 + Math.floor(this.ctx.rng() * 3)) % 4;
    return [first, second];
  }

  /**
   * Queue the monsters of the current wave from `main` sides, paced like a song: a trickle, a flood,
   * a pause, a last push. Returns the boss (if any), when the last one comes, and the first's health.
   */
  private queueWave(t: number, main: readonly number[]): { boss: MonsterKind | null; at: number; firstHpMul: number } {
    const st = this.state;
    // Build the wave, then pace it like a song: a trickle, a flood, a pause, the leader's charge.
    const list: Array<{ kind: MonsterKind; hpMul: number; side: number }> = [];
    let k = 0;
    let boss: MonsterKind | null = null;
    for (const sp of castleWave(st.wave, this.ctx.players.length, this.waves, this.themeOrder, this.bossOrder)) {
      if (isBoss(sp.kind)) boss = sp.kind;
      for (let i = 0; i < sp.count; i++) {
        const side = isBoss(sp.kind) || this.ctx.rng() < 0.75 ? main[k++ % main.length]! : Math.floor(this.ctx.rng() * 4);
        list.push({ kind: sp.kind, hpMul: sp.hpMul, side });
      }
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.rng() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    // Fixed time budget whatever the size: ~8 s trickle, ~12 s flood, a breather, ~6 s last push.
    const n = list.length;
    const trickle = Math.max(1, Math.round(n * 0.3));
    const flood = Math.max(1, Math.round(n * 0.5));
    const last = Math.max(1, n - trickle - flood);
    let at = t + 1;
    list.forEach((m, i) => {
      if (i < trickle) at += 8 / trickle;
      else if (i < trickle + flood) at += 12 / flood;
      else at += i === trickle + flood ? 3.5 : 6 / last;
      this.pending.push({ at: isBoss(m.kind) ? t + 2 : at, ...m });
    });
    return { boss, at, firstHpMul: list[0]?.hpMul ?? 1 };
  }

  /**
   * Gọi sớm: a vote to start the next wave now. Bots always agree; more than half of the people still
   * in need to ask. It goes through once nobody is still picking a card; everyone gets gold for the
   * seconds skipped.
   */
  private callEarly(p: GamePlayer, t: number): void {
    const st = this.state;
    if (this.mode !== 'BREAK' || st.wave === 0 || p.state.roundState !== 'ACTIVE') return;
    const set = new Set(st.callers ? st.callers.split(',') : []);
    if (set.has(p.id)) set.delete(p.id); // press again to take it back
    else set.add(p.id);
    st.callers = [...set].join(',');
    this.tryCall(t);
  }

  private tryCall(t: number): void {
    const st = this.state;
    const people = this.ctx.players.filter((p) => p.state.roundState === 'ACTIVE' && !p.state.isBot);
    st.callNeed = Math.floor(people.length / 2) + 1;
    const yes = people.filter((p) => st.callers.split(',').includes(p.id)).length;
    const picking = st.loot !== '' || this.ctx.players.some((p) => p.state.roundState === 'ACTIVE' && (p.state.perkOffer !== '' || p.state.classOffer !== ''));
    if (people.length === 0 || yes < st.callNeed || picking || st.breakUntil - t <= 1) return;
    const skipped = Math.min(CASTLE.callGoldMax, Math.floor((st.breakUntil - t) * CASTLE.callGoldPerSecond));
    for (const o of this.ctx.players) if (o.state.roundState === 'ACTIVE') o.state.gold = Math.min(65535, o.state.gold + skipped);
    st.breakUntil = t + 1;
    st.callers = '';
    this.banner(`⏩ GỌI SỚM! +◉ ${skipped} cho cả đội`, t, 2);
  }

  private waveFlow(t: number): void {
    const st = this.state;
    if (this.mode === 'BREAK') {
      if (st.loot) return; // the boss loot is being shared out
      // Sân thử: no wave until one is asked for (the cards and the shop stay open).
      if (this.sandbox && !this.sandboxGo) {
        st.breakUntil = 0;
        return;
      }
      if (this.sandbox) this.sandboxGo = false;
      if (st.callers) this.tryCall(t);
      const picking = (p: GamePlayer) => p.state.roundState === 'ACTIVE' && (p.state.perkOffer !== '' || p.state.classOffer !== '');
      const waiting = this.ctx.players.some(picking);
      // Everyone picked: still time to shop and get ready before the wave.
      if (st.wave > 0 && !waiting) st.breakUntil = Math.min(st.breakUntil, Math.max(t + CASTLE.readySeconds, st.breakUntil - CASTLE.breakSeconds + CASTLE.readySeconds));
      if (t < st.breakUntil) return;
      // The next wave waits until every person has picked (someone gone for too long: picked for them).
      const people = this.ctx.players.filter((p) => !p.state.isBot && picking(p));
      if (people.length > 0 && t < st.breakUntil + CASTLE.pickWaitMax) {
        st.breakUntil = Math.max(st.breakUntil, t); // the timer shows 0 while it waits
        return;
      }
      for (const p of this.ctx.players) {
        // Never awaken anyone by default: a class is always the player's own choice (bots take it).
        if (p.state.classOffer !== '' && p.state.isBot) this.awaken(p, p.state.classOffer.split(',')[0]!);
        else {
          const first = this.offerOf(p.id)[0];
          if (first) this.applyPerk(p, first);
        }
        p.state.perkOffer = '';
        p.state.classOffer = '';
      }
      st.wave++;
      this.pillUsed.clear();
      this.lifetimes = [];
      this.gatesAtStart = st.gates.reduce((a, g) => a + g, 0);
      st.breakUntil = 0;
      st.callers = '';
      this.mode = 'WAVE';
      const main = this.pickSides(st.wave);
      st.sides = main.join(',');
      const from = main.map((i) => SIDE_NAMES[SIDES[i]!]).join(' + ');
      this.undeadWave = waveTheme(st.wave, this.themeOrder)?.undead === true;
      this.sharkWave = waveTheme(st.wave, this.themeOrder)?.sharks === true;
      this.surge = 0;
      const { boss, at, firstHpMul } = this.queueWave(t, main);
      this.waveBoss = boss;
      if (boss) this.relics.bossFightStart();
      this.leaderAt = boss ? 0 : at + 1;
      this.leaderWave = { side: main[0]!, hpMul: firstHpMul };
      const theme = waveTheme(st.wave, this.themeOrder)?.name;
      st.night = nightSky(st.wave, this.themeOrder);
      this.banner(boss ? `★ BOSS: ${(BOSS_NAMES[boss] ?? '').toUpperCase()} — từ phía ${from}` : theme ? `ĐỢT ${st.wave}: ${theme} — từ phía ${from}` : `ĐỢT ${st.wave} — quái tràn từ phía ${from}!`, t, 3);
      this.thienKiep(t);
      return;
    }
    // The wave leader (an elite heavy) arrives at the end with a fanfare.
    if (this.leaderAt > 0 && t >= this.leaderAt) {
      this.leaderAt = 0;
      const kinds: MonsterKind[] = st.wave >= 3 ? ['SHIELD', 'SKELETON', 'SLIME'] : ['SKELETON', 'SLIME'];
      const kind = kinds[Math.floor(this.ctx.rng() * kinds.length)]!;
      const b = this.spawn(kind, t, this.leaderWave.hpMul * 2.5, this.leaderWave.side);
      b.leader = true;
      b.elite = b.elite || 'GIANT';
      b.m.elite = b.elite;
      b.m.maxHp = b.m.hp = Math.round(b.m.maxHp * (b.elite === 'GIANT' ? 1 : 2));
      this.banner(`★ Thủ lĩnh ${ELITE_NAMES[b.elite as keyof typeof ELITE_NAMES] ?? ''} xuất hiện!`, t, 2.5);
    }
    if (this.pending.length > 0 || this.leaderAt > 0 || this.brains.some((b) => b.m.state !== 'DIE')) return;
    // Lượt 2: a normal wave comes again once its first lot is down (twice the kills, never more at once).
    if (this.surge < WAVE_SURGES - 1 && !isBossWave(st.wave, this.waves)) {
      this.surge++;
      this.queueWave(t + SURGE_PAUSE, st.sides.split(',').map(Number));
      this.banner(`ĐỢT ${st.wave} · LƯỢT ${this.surge + 1}: quái tràn tiếp!`, t, 2.5);
      return;
    }
    if (st.wave >= this.waves && !this.sandbox) {
      this.cleared = true;
      return;
    }
    this.mode = 'BREAK';
    st.breakUntil = t + CASTLE.breakSeconds;
    st.night = 0;
    this.sharkWave = false;
    st.sides = '';
    const adapted = isBossWave(st.wave, this.waves) ? '' : this.adapt();
    this.banner(`★ ĐỢT ${st.wave} — THỦ THÀNH THÀNH CÔNG!${adapted}`, t, 3);
    // A boss fell: its loot is drafted (in order of cống hiến); the break lasts until that is done.
    if (this.waveBoss) {
      const done = this.relics.bossDefeated(this.waveBoss, t);
      st.breakUntil = Math.max(st.breakUntil, done + CASTLE.readySeconds);
      this.waveBoss = null;
    } else if (this.kiepLive) {
      // Thiên Kiếp survived: its loot is drafted like a boss's.
      const done = this.relics.bossDefeated('THIEN_KIEP', t);
      st.breakUntil = Math.max(st.breakUntil, done + CASTLE.readySeconds);
    }
    this.kiepLive = false;

    for (let i = 0; i < 4; i++) st.gates[i] = Math.min(st.gateMax, (st.gates[i] ?? 0) + st.gateMax * CASTLE.gateRepair);
    st.keep = Math.min(st.keepMax, st.keep + st.keepMax * 0.1);
    this.arrows.length = 0;
    for (const p of this.ctx.players) {
      if (p.state.roundState !== 'ACTIVE') continue;
      p.state.perkOffer = this.dealPerks(p).join(',');
      if (p.state.heroClass === '') {
        p.state.classOffer = this.classFor(p);
      }
      p.state.gold += GOLD.waveBonus;
      // Rested mounts come back at full health.
      for (const m of ownedMounts(p.state.mounts)) this.mountHpLeft.delete(`${p.id}:${m}`);
      if (isMountId(p.state.mount)) p.state.mountHp = mountHpMax(p.state.mount, mountLevelOf(p.state.mounts, p.state.mount));
      this.stockShop(p);
      if (p.state.downed) this.standUp(p, PLAYER_HP.reviveHp, t);
      p.state.hp = Math.min(this.maxHp(p), p.state.hp + PLAYER_HP.waveHeal);
    }
  }

  private dealPerks(p: GamePlayer): PerkId[] {
    const perks = parsePerks(p.state.perks);
    // Five skill lines at most: then only the lines you have (and Rèn / Nâng Nguyên Tố) come up.
    const full = perkLines(perks) >= PERK_LINES_MAX;
    const pool = PERK_IDS.filter((id) =>
      id === 'FORGE' ? isWeaponId(p.state.weapon) && p.state.weapon !== 'FIST' && p.state.weaponTier < this.classes.forgeCap(p, ULT_TIER - 1)
        : id === 'ELEM' ? p.state.element !== '' && p.state.elementLevel < ELEMENT_MAX_LEVEL
          : (perks[id] ?? 0) < PERK_MAX && (!full || (perks[id] ?? 0) > 0),
    );
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    return pool.slice(0, 3);
  }

  private applyPerk(p: GamePlayer, perk: PerkId): void {
    if (perk === 'ELEM') {
      p.state.elementLevel = Math.min(ELEMENT_MAX_LEVEL, p.state.elementLevel + 1);
      return;
    }
    if (perk === 'FORGE') {
      p.state.weaponTier = Math.min(this.classes.forgeCap(p, ULT_TIER - 1), p.state.weaponTier + 1);
      this.giveWeapon(p, p.state.weapon as WeaponId, p.state.weaponTier);
      // Picks are counted (Đại Thợ Rèn needs two).
      const counted = parsePerks(p.state.perks);
      counted.FORGE = Math.min(PERK_MAX, (counted.FORGE ?? 0) + 1);
      p.state.perks = formatPerks(counted);
      return;
    }
    const perks = parsePerks(p.state.perks);
    perks[perk] = Math.min(PERK_MAX, (perks[perk] ?? 0) + 1);
    p.state.perks = formatPerks(perks);
  }

  private resetPlayer(p: GamePlayer): void {
    p.state.weapon = '';
    p.state.weaponTier = 0;
    p.state.perks = '';
    p.state.perkOffer = '';
    p.state.rage = 0;
    p.state.hp = PLAYER_HP.max;
    p.state.downed = false;
    p.state.revive = 0;
    p.state.hookUntil = 0;
    p.state.gold = 0;
    p.state.kit = '0:0:';
    p.state.bag = '';
    p.state.pendingWeapon = '';
    p.state.heroClass = '';
    p.state.shield = 0;
    p.state.classOffer = '';
    p.state.skillReady = 0;
    p.state.skillUntil = 0;
    p.state.mounts = '';
    p.state.mount = '';
    p.state.mountHp = 0;
    p.state.mountReady = 0;
    p.state.elementLevel = 1;
    p.state.elementRepick = false;
    p.state.moveMul = 1;
  }

  private spawnPending(t: number): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const pd = this.pending[i]!;
      if (t < pd.at) continue;
      this.spawn(pd.kind, t, pd.hpMul, pd.side);
      this.pending.splice(i, 1);
    }
  }

  private spawn(kind: MonsterKind, t: number, hpMul: number, side: number, at?: { x: number; z: number }): MonsterBrain {
    const info = MONSTERS[kind];
    const m = new Monster();
    m.id = this.nextId++;
    m.kind = kind;
    const boss = isBoss(kind);
    const lane = (this.ctx.rng() * 2 - 1) * (MAP.door - 0.6);
    const lairR = parseTerrain(this.state.terrain)[side] === 'MAZE' ? CASTLE_MAZE.lairR : MAP.lairR;
    const pos = at ?? sidePoint(side, lairR, boss ? 0 : (this.ctx.rng() * 2 - 1) * MAP.lairSpread);
    m.x = pos.x;
    m.z = pos.z;
    m.y = info.fly;
    m.yaw = 0;
    let elite: EliteAffix | '' = '';
    if (!boss && !at && this.ctx.rng() < eliteChance(this.state.wave)) elite = ELITE_AFFIXES[Math.floor(this.ctx.rng() * ELITE_AFFIXES.length)]!;
    const bossHp = BOSS_HP_PER_PLAYER[kind];
    const adapt = this.adaptive();
    let hp = (bossHp ? bossHp * this.ctx.players.length : info.hp) * hpMul * (bossHp ? 1 + (adapt - 1) / 2 : adapt);
    if (elite) hp *= ELITE.hpMul * (elite === 'GIANT' ? ELITE.giantHpMul : 1);
    m.maxHp = Math.round(hp);
    m.hp = m.maxHp;
    m.elite = elite;
    m.state = kind === 'DRAGON' ? 'FLY' : 'WALK';
    if (boss) m.phase = 1;
    if (kind === 'THIEN_DE') m.y = THIEN_DE_HOVER;
    this.state.monsters.push(m);
    const undead = this.undeadWave && (kind === 'SKELETON' || kind === 'ARCHER' || kind === 'SHIELD');
    const b: MonsterBrain = {
      m, side, lane, inside: false, hitReady: t + 1, removeAt: 0, stunUntil: 0, confusedUntil: 0, wanderYaw: 0, bornAt: t,
      elite, speedMul: elite === 'FAST' ? ELITE.fastMul : 1, shootReady: t + 1 + this.ctx.rng(),
      frostStacks: 0, frostUntil: 0, frostMul: 1, burnUntil: 0, burnDps: 0,
      ...(undead ? { sp: { undead: 1 } } : {}),
    };
    if (kind === 'DRAGON') {
      b.phase = 'FLY';
      b.phaseUntil = t + DRAGON.flySeconds;
      b.angle = Math.atan2(m.z, m.x);
    } else if (kind === 'COLOSSUS') {
      b.bossPhase = 'CHASE';
      b.bossUntil = t + COLOSSUS.slamEvery;
      b.stompReady = t + COLOSSUS.stompEvery;
    } else if (kind === 'MINOTAUR' || kind === 'SLIME_KING') {
      b.bossPhase = 'CHASE';
      b.bossUntil = t + (kind === 'MINOTAUR' ? MINOTAUR.chaseSeconds : SLIME_KING.hopEvery);
      b.splits = 0;
    }
    this.brains.push(b);
    return b;
  }

  /** Quái thích nghi: health multiplier from the team's power and from how fast they clear waves. */
  private adaptive(): number {
    const team = this.ctx.players.filter((p) => p.state.roundState === 'ACTIVE');
    return adaptiveHpMul(team.map((p) => ({
      tier: p.state.weaponTier,
      cards: Object.values(parsePerks(p.state.perks)).reduce((a, n) => a + (n ?? 0), 0),
      awakened: p.state.heroClass !== '',
    }))) * (1 + this.adaptHeat);
  }

  /**
   * Thiên Kiếp: while someone holds Pháp Tướng, every second (normal) wave heaven sends its envoys —
   * 2 the first time, one more each time after.
   */
  private thienKiep(t: number): void {
    const st = this.state;
    if (isBossWave(st.wave, this.waves) || st.wave - this.kiepWave < KIEP_EVERY) return;
    const holder = this.ctx.players.some((p) => p.state.roundState === 'ACTIVE' && isWeaponId(p.state.weapon) && p.state.weapon !== 'FIST' && hasAvatar(p.state.weaponTier, parseKit(p.state.kit).armor, parseKit(p.state.kit).lost));
    if (!holder) return;
    this.kiepWave = st.wave;
    const n = KIEP_FIRST + this.kiepTimes;
    this.kiepTimes++;
    this.kiepLive = true;
    this.relics.bossFightStart();
    const hpMul = 1 + Math.floor((st.wave - 1) / STAGE_WAVES) * 0.7;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + this.ctx.rng();
      const at = { x: Math.cos(a) * 26, z: Math.sin(a) * 26 };
      this.specials.schedule(t + 1 + k * 0.6, (tt) => {
        this.ctx.flash?.('BOLT', '', at.x, at.z);
        this.spawn('THIEN_KIEP', tt, hpMul, k % 4, at);
      });
    }
    this.banner(`⚡ THIÊN KIẾP GIÁNG LÂM — ${n} Thiên Kiếp Sứ săn người mang Pháp Tướng!`, t, 3.5);
  }

  private kiep!: ThienKiep;
  /** Thiên Kiếp: the last wave it came, how many times it came, whether this wave has one. */
  private kiepWave = -99;
  private kiepTimes = 0;
  private kiepLive = false;

  /** Độ Kiếp Đan: who has used theirs this wave. */
  private readonly pillUsed = new Set<string>();

  /** Quái thích nghi: how much tougher (×(1 + heat)) after waves cleared too easily. */
  private adaptHeat = 0;
  /** This wave's monster lifetimes (s) and the gates' total health when it began. */
  private lifetimes: number[] = [];
  private gatesAtStart = 0;

  private noteDeath(b: MonsterBrain, t: number): void {
    if (!isBoss(b.m.kind as MonsterKind) && b.bornAt !== undefined) this.lifetimes.push(t - b.bornAt);
  }

  /** A normal wave is over: monsters dying almost as they come out → tougher; gates falling → easier. */
  private adapt(): string {
    const life = this.lifetimes;
    const gates = this.state.gates.reduce((a, g) => a + g, 0);
    const lost = this.gatesAtStart > 0 ? Math.max(0, (this.gatesAtStart - gates) / this.gatesAtStart) : 0;
    if (life.length < 8) return '';
    const avg = life.reduce((a, n) => a + n, 0) / life.length;
    const before = this.adaptHeat;
    if (lost > ADAPT.easeGateLoss || avg > ADAPT.slowLife) this.adaptHeat -= ADAPT.ease;
    else if (avg < ADAPT.fastLife) this.adaptHeat += ADAPT.fastStep;
    else if (avg < ADAPT.quickLife) this.adaptHeat += ADAPT.quickStep;
    this.adaptHeat = Math.max(0, Math.min(ADAPT.max, this.adaptHeat));
    if (this.adaptHeat > before + 0.01) return ` · Quái mạnh lên ×${(1 + this.adaptHeat).toFixed(2)}`;
    if (this.adaptHeat < before - 0.01) return ` · Quái dịu lại ×${(1 + this.adaptHeat).toFixed(2)}`;
    return '';
  }

  // --- monster helpers ---------------------------------------------------------------------------

  private scale(b: MonsterBrain): number {
    return b.elite === 'GIANT' ? 1.8 : b.elite ? 1.35 : 1;
  }

  private radius(b: MonsterBrain): number {
    return MONSTERS[b.m.kind as MonsterKind].radius * this.scale(b);
  }

  /**
   * Height of a monster's body that a fist line is judged against: its centre, or — for the very
   * tall ones (giants, Thiên Đế) — the point of the body axis nearest to the line (legs, chest, head all count).
   */
  private lineY(b: MonsterBrain, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    const h = HEIGHT[b.m.kind as MonsterKind] * this.scale(b);
    if (h < 6) return this.centerY(b);
    const h2 = dx * dx + dz * dz;
    const along = h2 > 1e-6 ? ((b.m.x - ox) * dx + (b.m.z - oz) * dz) / h2 : 0;
    return Math.max(b.m.y + 0.5, Math.min(b.m.y + h - 0.3, oy + dy * along));
  }

  private centerY(b: MonsterBrain): number {
    return b.m.y + (HEIGHT[b.m.kind as MonsterKind] * this.scale(b)) / 2;
  }

  /**
   * Height to aim at on a monster for a ray from (ox, oy, oz) along (dx, dy, dz): its centre, or for
   * the giant the point on its tall body axis closest to the ray (legs, chest, head all count).
   */
  private aimY(b: MonsterBrain, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    const nape = NAPE[b.m.kind as MonsterKind];
    if (!nape || b.m.kind === 'TITAN_S') return this.centerY(b);
    const h2 = dx * dx + dz * dz;
    const along = h2 > 1e-6 ? ((b.m.x - ox) * dx + (b.m.z - oz) * dz) / h2 : 0;
    return Math.max(b.m.y + 0.5, Math.min(b.m.y + nape.height * this.scale(b) - 0.3, oy + dy * along));
  }

  /** Cự Nhân's weak spot: the crystal on the back of its neck. */
  private napePoint(b: MonsterBrain): { x: number; y: number; z: number } {
    const back = this.radius(b) * COLOSSUS.napeBack;
    const h = (NAPE[b.m.kind as MonsterKind]?.height ?? COLOSSUS.height) * this.scale(b);
    return { x: b.m.x - Math.sin(b.m.yaw) * back, y: b.m.y + h * COLOSSUS.napeUp, z: b.m.z - Math.cos(b.m.yaw) * back };
  }

  /** Did this weapon hit by `by` land on the nape? (close enough, or a shot aimed through it) */
  private napeHit(b: MonsterBrain, by: GamePlayer): boolean {
    const n = this.napePoint(b);
    const s = by.sim.state;
    const nape = NAPE[b.m.kind as MonsterKind] ?? NAPE.COLOSSUS!;
    if (Math.hypot(n.x - s.x, n.y - (s.y + 1), n.z - s.z) <= nape.reach) return true;
    const ranged = isWeaponId(by.state.weapon) && WEAPONS[by.state.weapon].ranged;
    const a = this.aim;
    if (!ranged || !a || a.id !== by.id) return false;
    const vx = n.x - a.ox;
    const vy = n.y - a.oy;
    const vz = n.z - a.oz;
    const along = vx * a.dx + vy * a.dy + vz * a.dz;
    return along > 0 && Math.hypot(vx - a.dx * along, vy - a.dy * along, vz - a.dz * along) <= nape.ray;
  }

  private speed(b: MonsterBrain): number {
    const frost = this.elapsed < b.frostUntil ? b.frostMul : 1;
    const howl = (b.sp?.howl ?? 0) > this.elapsed ? WOLF_PACK.howlMul : 1;
    return MONSTERS[b.m.kind as MonsterKind].speed * b.speedMul * frost * howl * (b.m.enraged ? ENRAGE.speedMul : 1);
  }

  /** Can a ground monster reach this player (not up on a wall / tower)? */
  private reachable(b: MonsterBrain, p: GamePlayer): boolean {
    return Math.abs(p.sim.state.y - b.m.y) < 1.4;
  }

  /**
   * Best prey for a hunter: close, alone, hurt and reachable — smarter monsters pick off
   * stragglers instead of charging the group.
   */
  private prey(b: MonsterBrain, players: readonly GamePlayer[], within: number, needReach: boolean): GamePlayer | null {
    let best: GamePlayer | null = null;
    let bestScore = Infinity;
    for (const p of players) {
      if (p.state.downed || (needReach && !this.reachable(b, p))) continue;
      const s = p.sim.state;
      const d = Math.hypot(s.x - b.m.x, s.z - b.m.z);
      if (d > within) continue;
      const alone = !players.some((o) => o !== p && Math.hypot(o.sim.state.x - s.x, o.sim.state.z - s.z) < 6);
      const score = d - (alone ? 5 : 0) + (p.state.hp < 40 ? -3 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  /** Where a walker heads: its gate (the keep once the gate is down) — via the bridge, around holes. */
  private objective(b: MonsterBrain): { x: number; z: number; atTarget: boolean } {
    const m = b.m;
    const rad = this.radius(b);
    const gateDown = (this.state.gates[b.side] ?? 0) <= 0;
    const { r, l } = sideFrame(b.side, m.x, m.z);
    if (b.inside || (gateDown && r < MAP.wallOut + rad + 0.5 && Math.abs(l) < MAP.door)) {
      const p = sidePoint(b.side, KEEP.lowHalf + rad, b.lane * 0.6);
      return { ...p, atTarget: b.inside && r <= KEEP.lowHalf + rad + 0.25 };
    }
    const target = gateDown ? sidePoint(b.side, MAP.wallOut - 0.5, 0) : sidePoint(b.side, MAP.wallOut + rad, b.lane);
    // Mê Cung: wind through the hedge rows.
    if (parseTerrain(this.state.terrain)[b.side] === 'MAZE' && !MONSTERS[b.m.kind as MonsterKind].fly && this.radius(b) <= CASTLE_MAZE.bigRadius) {
      const wp = mazeWaypoint(r, l);
      if (wp) return { ...sidePoint(b.side, wp.r, wp.l), atTarget: false };
    }
    // Smart: cross the moat on the bridge instead of wading with the sharks (unless it is raised).
    if (!this.cw.bridgeUp[b.side] && r > MOAT.rOut - 0.2 && r < MOAT.rOut + 6 && Math.abs(l) > MOAT.bridge - 0.6) {
      return { ...sidePoint(b.side, MOAT.rOut + 0.5, Math.max(-(MOAT.bridge - 0.8), Math.min(MOAT.bridge - 0.8, l))), atTarget: false };
    }
    // Smart: step around cracking / missing floor tiles ahead.
    if (r > PIT.rIn - 2 && r < PIT.rIn + PIT.rows * PIT.tile + 1) {
      const ahead = sidePoint(b.side, r - 1.8, l);
      const tile = pitTileAt(ahead.x, ahead.z);
      if (tile >= 0 && this.state.tiles[tile] !== 0) {
        const dodge = l >= 0 ? 3.2 : -3.2;
        return { ...sidePoint(b.side, r - 0.4, l + dodge), atTarget: false };
      }
    }
    return { ...target, atTarget: !gateDown && r <= MAP.wallOut + rad + 0.15 && Math.abs(l - b.lane) < 1 };
  }

  private breakGate(side: number, amount: number): void {
    const st = this.state;
    const before = st.gates[side] ?? 0;
    if (before <= 0) {
      st.keep = Math.max(0, st.keep - amount);
      return;
    }
    st.gates[side] = Math.max(0, before - amount);
    if (st.gates[side] === 0) {
      const g = sidePoint(side, MAP.wallOut, 0);
      this.ctx.flash?.('GATE_BREAK', '', g.x, g.z);
      this.banner(`⚠ CỔNG ${SIDE_NAMES[SIDES[side]!].toUpperCase()} ĐÃ VỠ!`, this.elapsed, 2.5);
    }
  }

  /** Hit the gate (or the keep once inside). */
  private siege(b: MonsterBrain, dps0: number, dt: number, t: number): void {
    b.m.state = 'ATTACK';
    const dps = dps0 / PACE; // Nhịp trận: monsters batter the gates as much slower as they attack
    if (Math.floor(t * 2) !== Math.floor((t - dt) * 2)) this.ctx.flash?.('GATE_HIT', '', b.m.x, b.m.z);
    // Inside, the keep's thick walls take half damage.
    if (b.inside) this.state.keep = Math.max(0, this.state.keep - dps * 0.5 * dt);
    else this.breakGate(b.side, dps * dt);
  }

  /** Walls stop everything that walks: only a broken gate lets monsters into the yard. */
  private confine(b: MonsterBrain): void {
    const m = b.m;
    const rad = this.radius(b);
    if (b.inside) {
      const lim = MAP.wallIn - rad;
      m.x = Math.max(-lim, Math.min(lim, m.x));
      m.z = Math.max(-lim, Math.min(lim, m.z));
      const k = KEEP.lowHalf + rad;
      if (Math.abs(m.x) < k && Math.abs(m.z) < k) {
        if (Math.abs(m.x) > Math.abs(m.z)) m.x = Math.sign(m.x || 1) * k;
        else m.z = Math.sign(m.z || 1) * k;
      }
      return;
    }
    const ring = Math.max(Math.abs(m.x), Math.abs(m.z));
    if (ring >= MAP.wallOut + rad) return;
    const side = Math.abs(m.z) >= Math.abs(m.x) ? (m.z < 0 ? 0 : 2) : m.x > 0 ? 1 : 3;
    const f = sideFrame(side, m.x, m.z);
    if ((this.state.gates[side] ?? 0) <= 0 && Math.abs(f.l) < MAP.door - rad * 0.5) {
      // Through the broken doorway.
      b.side = side;
      if (f.r < MAP.wallIn - rad) b.inside = true;
      return;
    }
    const out = sidePoint(side, MAP.wallOut + rad, f.l);
    m.x = out.x;
    m.z = out.z;
  }

  private moveToward(m: Monster, x: number, z: number, speed: number, dt: number): void {
    const dx = x - m.x;
    const dz = z - m.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    const step = Math.min(d, speed * dt);
    m.x += (dx / d) * step;
    m.z += (dz / d) * step;
    m.yaw = Math.atan2(dx, dz);
  }

  private slowAt(b: MonsterBrain): number {
    const m = b.m;
    if (MONSTERS[m.kind as MonsterKind].fly) return 1;
    let k = 1;
    if (this.puddles.some((pd) => Math.hypot(pd.x - m.x, pd.z - m.z) < ELEMENT_FX.puddleRadius)) k *= PVE.puddleSlow;
    if (inMoat(m.x, m.z, this.cw.bridgeUp)) k *= MOAT.slow;
    return k * this.elements.poolSlow(m.x, m.z);
  }

  /** Contact attack on a player next to the monster. */
  private contact(b: MonsterBrain, p: GamePlayer, t: number): void {
    if (t < b.hitReady) return;
    if (this.monsterSwimming(b)) return; // swimming: can't bite
    // Not through walls.
    if (!this.los(b.m.x, Math.min(this.centerY(b), b.m.y + 1.2), b.m.z, p.sim.state.x, p.sim.state.y + 0.9, p.sim.state.z)) return;
    const s = p.sim.state;
    const m = b.m;
    if (Math.hypot(s.x - m.x, s.z - m.z) > this.radius(b) + 0.6 || Math.abs(s.y + 0.8 - this.centerY(b)) > 1.6 + this.radius(b)) return;
    b.hitReady = t + MONSTER_HIT.cooldown * (m.enraged ? ENRAGE.cooldownMul : 1);
    m.state = 'ATTACK';
    this.hurt(p, PLAYER_HP.hit[m.kind as MonsterKind] * (b.elite ? 1.4 : 1), m.x, m.z, t, MONSTER_HIT.knockback, MONSTER_HIT.stun);
    this.relics.onHurtBy(b, p, t);
  }

  // --- monster kinds -----------------------------------------------------------------------------

  /** Slimes / skeletons / shields march on their gate (bats hunt players); players close by get hit. */
  private walker(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    const info = MONSTERS[m.kind as MonsterKind];
    const prey = this.prey(b, players, info.huntsPlayers ? 99 : 2.5, !info.fly);
    const decoy = this.nearestClone(m.x, m.z, info.huntsPlayers ? 99 : 4);
    const decoyFirst = !!decoy && (!prey || decoy.d < Math.hypot(prey.sim.state.x - m.x, prey.sim.state.z - m.z) + 3);
    if (info.fly) m.y = info.fly + Math.sin(t * 4 + m.id) * 0.25 + (prey ? Math.max(0, prey.sim.state.y) : 0);
    if (decoyFirst && decoy) {
      m.state = 'WALK';
      this.moveToward(m, decoy.x, decoy.z, this.speed(b) * this.slowAt(b), dt);
      return;
    }
    if (prey) {
      m.state = 'WALK';
      const ps = prey.sim.state;
      if (Math.hypot(ps.x - m.x, ps.z - m.z) > this.radius(b) + 0.3) this.moveToward(m, ps.x, ps.z, this.speed(b) * this.slowAt(b), dt);
      this.contact(b, prey, t);
      return;
    }
    const goal = this.objective(b);
    if (goal.atTarget) {
      this.siege(b, info.gateDps * (b.elite ? 1.5 : 1), dt, t);
      return;
    }
    m.state = 'WALK';
    this.moveToward(m, goal.x, goal.z, this.speed(b) * this.slowAt(b), dt);
  }

  /** Cung thủ: keeps its distance and shoots real (dodgeable) arrows — wall-top players first. */
  private archer(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    let target: GamePlayer | null = null;
    let bestScore = Infinity;
    for (const p of players) {
      const s = p.sim.state;
      const d = Math.hypot(s.x - m.x, s.z - m.z);
      if (d > ARCHER_AI.range + 6) continue;
      const score = d - s.y * 3; // players up high are the favourite targets
      if (score < bestScore) {
        bestScore = score;
        target = p;
      }
    }
    if (!target) {
      const goal = this.objective(b);
      if (goal.atTarget) this.siege(b, MONSTERS.ARCHER.gateDps, dt, t);
      else {
        m.state = 'WALK';
        this.moveToward(m, goal.x, goal.z, this.speed(b) * this.slowAt(b), dt);
      }
      return;
    }
    const s = target.sim.state;
    const d = Math.hypot(s.x - m.x, s.z - m.z);
    if (d > ARCHER_AI.range) {
      m.state = 'WALK';
      this.moveToward(m, s.x, s.z, this.speed(b) * this.slowAt(b), dt);
    } else if (d < ARCHER_AI.minRange) {
      m.state = 'WALK';
      this.moveToward(m, m.x * 2 - s.x, m.z * 2 - s.z, this.speed(b) * this.slowAt(b), dt); // back off
    } else {
      m.state = 'ATTACK';
      m.yaw = Math.atan2(s.x - m.x, s.z - m.z);
    }
    if (d <= ARCHER_AI.range && t >= (b.shootReady ?? 0) && !this.monsterSwimming(b)) {
      b.shootReady = t + ARCHER_AI.cooldown * (b.elite === 'FAST' ? 0.6 : 1) * (m.enraged ? ENRAGE.cooldownMul : 1);
      const fy = this.centerY(b) + 0.2;
      const ty = s.y + 1;
      const dist = Math.hypot(s.x - m.x, ty - fy, s.z - m.z) || 1;
      const v = ARCHER_AI.arrowSpeed;
      this.arrows.push({ x: m.x, y: fy, z: m.z, vx: ((s.x - m.x) / dist) * v, vy: ((ty - fy) / dist) * v, vz: ((s.z - m.z) / dist) * v, until: t + dist / v + 0.4 });
      // Xạ Thủ Sao Chép: the shot looks like its copied weapon's (the client picks it from the id).
      this.ctx.flash?.(m.kind === 'MIMIC_SHOT' ? 'MIMIC_SHOT' : 'MSHOT', m.kind === 'MIMIC_SHOT' ? `m${m.id}` : '', m.x, m.z, s.x, s.z, fy, ty);
    }
  }

  /** Yêu tinh ôm bom: ignores players, runs to its gate (or the keep) and blows up. */
  private bomber(b: MonsterBrain, dt: number, t: number): void {
    const m = b.m;
    if (b.fuseAt !== undefined) {
      m.state = 'ATTACK';
      if (t >= b.fuseAt) this.explode(b, t, true);
      return;
    }
    const goal = this.objective(b);
    if (goal.atTarget) {
      b.fuseAt = t + BOMBER_AI.fuse;
      return;
    }
    m.state = 'WALK';
    this.moveToward(m, goal.x, goal.z, this.speed(b) * this.slowAt(b), dt);
  }

  /** Boom: hurts players and monsters around; at a gate it also smashes the gate (or the keep). */
  private explode(b: MonsterBrain, t: number, atTarget: boolean, killer?: GamePlayer): void {
    const m = b.m;
    const radius = m.kind === 'BOMBER' ? BOMBER_AI.radius : ELITE.explodeRadius;
    this.ctx.flash?.('EXPLODE', '', m.x, m.z);
    if (atTarget) {
      if (b.inside) this.state.keep = Math.max(0, this.state.keep - BOMBER_AI.gateDamage);
      else this.breakGate(b.side, BOMBER_AI.gateDamage);
    }
    for (const p of this.ctx.players) {
      if (p.state.roundState !== 'ACTIVE' || p.state.downed) continue;
      const s = p.sim.state;
      if (Math.hypot(s.x - m.x, s.z - m.z) > radius || Math.abs(s.y - m.y) > 2) continue;
      this.hurt(p, (m.kind === 'BOMBER' ? BOMBER_AI.playerDamage : ELITE.explodeDamage) * (killer ? 0.5 : 1), m.x, m.z, t, 11, 0.6);
    }
    if (m.state !== 'DIE') {
      m.hp = 0;
      m.state = 'DIE';
      b.removeAt = t + 0.2;
    }
    for (const o of this.alive()) {
      if (Math.hypot(o.m.x - m.x, o.m.z - m.z) > radius + this.radius(o)) continue;
      if (killer) this.damage(o, BOMBER_AI.monsterDamage, killer, t, { magic: true });
      else {
        o.m.hp = Math.max(0, o.m.hp - BOMBER_AI.monsterDamage);
        o.m.hitAt = t;
        if (o.m.hp <= 0) this.kill(o, t);
      }
    }
  }

  /** Dragon: circles the castle, lands near the players, breathes fire, takes off again. */
  private dragon(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    const rush = m.enraged ? ENRAGE.cooldownMul : 1;
    if (b.phase === 'FLY') {
      b.angle = (b.angle ?? 0) + dt * 0.35;
      this.moveToward(m, Math.cos(b.angle) * DRAGON_CIRCLE, Math.sin(b.angle) * DRAGON_CIRCLE, this.speed(b) * 1.8, dt);
      m.y += (MONSTERS.DRAGON.fly - m.y) * Math.min(1, dt * 1.5);
      m.state = 'FLY';
      // Rain of fireballs on players (a red ring shows where).
      if (t >= (b.fireAt ?? 0)) {
        b.fireAt = t + ((m.phase || 1) >= 2 ? BOSS_FX.dragonMeteorEvery : DRAGON.fireballEvery) * rush;
        // Phase 2+: meteors on the gates too.
        if ((m.phase || 1) >= 2) {
          const side = Math.floor(this.ctx.rng() * 4);
          const g = sidePoint(side, MAP.wallOut + 1, (this.ctx.rng() - 0.5) * 4);
          const e = this.ctx.spawnEffect?.('MARK', '', g.x, g.z, 1.2);
          if (e) e.y2 = DRAGON.fireballRadius;
          this.ctx.flash?.('ORB', '', m.x, m.z, g.x, g.z, m.y + 1, 0.3);
          this.fireballs.push({ x: g.x, y: 0, z: g.z, at: t + 1.2, gate: side });
        }
        const pool = players.filter((p) => !p.state.downed);
        const p = pool[Math.floor(this.ctx.rng() * pool.length)];
        if (p) {
          const ps = p.sim.state;
          const travel = Math.max(0.5, Math.hypot(ps.x - m.x, ps.y - m.y, ps.z - m.z) / 34);
          this.ctx.flash?.('ORB', '', m.x, m.z, ps.x, ps.z, m.y + 1, ps.y + 0.3);
          const e = this.ctx.spawnEffect?.('MARK', '', ps.x, ps.z, travel);
          if (e) {
            e.y = ps.y;
            e.y2 = DRAGON.fireballRadius;
          }
          this.fireballs.push({ x: ps.x, y: ps.y, z: ps.z, at: t + travel });
        }
      }
      if (t >= (b.phaseUntil ?? 0)) {
        b.landed = false;
        b.phase = 'LAND';
        b.phaseUntil = t + DRAGON.landSeconds;
        b.breathAt = t + DRAGON.breathDelay * rush;
      }
      return;
    }
    const prey = this.prey(b, players, 99, false);
    const ground = prey ? Math.max(0, prey.sim.state.y) : 0;
    m.y += (ground - m.y) * Math.min(1, dt * 3);
    // Touchdown: a shockwave throws everyone near back.
    if (!b.landed && Math.abs(m.y - ground) < 0.8) {
      b.landed = true;
      this.ctx.flash?.('QUAKE', '', m.x, m.z);
      for (const p of players) {
        const ps = p.sim.state;
        if (Math.hypot(ps.x - m.x, ps.z - m.z) > DRAGON.landRadius || Math.abs(ps.y - m.y) > 2) continue;
        {
          this.hurt(p, DRAGON.landDamage, m.x, m.z, t, 11, 0.6);
          this.dragonTrap(p, t);
        }
      }
      // Phase 3: the landing bursts into a ring of fire.
      if ((m.phase || 1) >= 3) {
        this.ctx.flash?.('FIRE_RING', '', m.x, m.z, m.x, m.z, m.y, BOSS_FX.dragonRingRadius);
        for (const p of players) {
          const ps = p.sim.state;
          if (Math.hypot(ps.x - m.x, ps.z - m.z) > BOSS_FX.dragonRingRadius || Math.abs(ps.y - m.y) > 3) continue;
          {
          this.hurt(p, BOSS_FX.dragonRingDamage, m.x, m.z, t, 12, 0.6);
          this.dragonTrap(p, t);
        }
        }
      }
    }
    if (prey && Math.abs(m.y - ground) < 0.6) {
      const dx = prey.sim.state.x - m.x;
      const dz = prey.sim.state.z - m.z;
      if (t < (b.breathAt ?? 0)) {
        m.yaw = Math.atan2(dx, dz);
        m.state = 'LAND';
        if (Math.hypot(dx, dz) > 5) this.moveToward(m, prey.sim.state.x, prey.sim.state.z, this.speed(b) * 0.6, dt);
      } else if (t < (b.breathAt ?? 0) + DRAGON.breathSeconds) {
        if (m.state !== 'BREATH') {
          m.state = 'BREATH';
          b.breathYaw = m.yaw;
          const by = b.breathYaw;
          this.ctx.flash?.('BREATH', '', m.x, m.z, m.x + Math.sin(by) * DRAGON.breathRange, m.z + Math.cos(by) * DRAGON.breathRange, m.y + 1.6, m.y + 0.5);
        }
        for (const p of players) {
          const ps = p.sim.state;
          const px = ps.x - m.x;
          const pz = ps.z - m.z;
          const pdist = Math.hypot(px, pz);
          if (pdist > DRAGON.breathRange || t < p.state.stunUntil || Math.abs(ps.y - m.y) > 3) continue;
          const ang = Math.acos(Math.max(-1, Math.min(1, (px * Math.sin(b.breathYaw!) + pz * Math.cos(b.breathYaw!)) / (pdist || 1))));
          if (ang < DRAGON.breathArc) {
            this.hurt(p, PLAYER_HP.breath, m.x, m.z, t, 12, 1.4);
            this.dragonTrap(p, t);
          }
        }
      } else {
        m.state = 'LAND';
      }
    }
    if (t >= (b.phaseUntil ?? 0)) {
      b.phase = 'FLY';
      b.phaseUntil = t + DRAGON.flySeconds * rush;
      b.angle = Math.atan2(m.z, m.x);
    }
  }

  /**
   * Cự Nhân: walks to its gate (it is far too big for the bridge railings to matter) and pounds it,
   * slams whoever it can reach — up on the walls too — after a telegraph, and stomps around its feet.
   */
  private colossus(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    const rush = m.enraged ? ENRAGE.cooldownMul : 1;
    // A slam on its way down.
    if (b.slam) {
      m.state = 'ATTACK';
      m.yaw = Math.atan2(b.slam.x - m.x, b.slam.z - m.z);
      if (t < b.slam.at) return;
      const sl = b.slam;
      b.slam = undefined;
      this.ctx.flash?.('SMASH', '', sl.x, sl.z);
      this.ctx.flash?.('QUAKE', '', sl.x, sl.z);
      for (const p of players) {
        const ps = p.sim.state;
        if (Math.hypot(ps.x - sl.x, ps.z - sl.z) > COLOSSUS.slamRadius || Math.abs(ps.y - sl.y) > 3) continue;
        this.hurt(p, COLOSSUS.slamDamage, sl.x, sl.z, t, COLOSSUS.slamKnock, 1);
      }
      // Slamming the gate area hurts the gate too.
      const f = sideFrame(b.side, sl.x, sl.z);
      if (Math.abs(f.l) < 4 && f.r > MAP.wallIn - 1 && f.r < MAP.wallOut + 4) this.breakGate(b.side, 8);
      b.bossUntil = t + COLOSSUS.slamEvery * rush;
      return;
    }
    // Đá văng: a kick sends whoever stands at its feet flying.
    if (t >= (b.sp?.kick ?? 0)) {
      const kicked = players.filter((p) => !p.state.downed && !this.clings.has(p.id) && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < COLOSSUS.kickRadius && p.sim.state.y < m.y + 1.5);
      if (kicked.length > 0) {
        b.sp = { ...(b.sp ?? {}), kick: t + COLOSSUS.kickEvery * rush };
        m.state = 'ATTACK';
        this.ctx.flash?.('KICK', '', m.x, m.z, kicked[0]!.sim.state.x, kicked[0]!.sim.state.z);
        for (const p of kicked) {
          this.hurt(p, COLOSSUS.kickDamage, m.x, m.z, t, COLOSSUS.kickKnock, 1);
          p.sim.state.vy = COLOSSUS.kickLift;
          p.sim.state.grounded = false;
        }
        return;
      }
    }
    // Boulder volleys at players (on the walls too); enraged, it also rips off wall chunks for the gate.
    if (t >= (b.sp?.volley ?? t + 2)) {
      b.sp = { ...(b.sp ?? {}), volley: t + COLOSSUS.volleyEvery * rush };
      const top = m.y + COLOSSUS.height * 0.9;
      const targets = players.filter((p) => !p.state.downed && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < 34);
      const rocks = (m.phase || 1) >= 2 ? 5 : COLOSSUS.volleyRocks - 1;
      for (let k = 0; k < rocks && targets.length > 0; k++) {
        const p = targets[k % targets.length]!;
        const ps = p.sim.state;
        const spread = k === 0 ? 0 : 2.5;
        const a = this.ctx.rng() * Math.PI * 2;
        this.specials.throwRock(m.x, m.z, top, ps.x + Math.cos(a) * spread, ps.y, ps.z + Math.sin(a) * spread, b.side, t, 1.2 + k * 0.25, { gate: 0, damage: 14 });
      }
      if (targets.length > 0) m.state = 'ATTACK';
    } else if (b.sp?.volley === undefined) b.sp = { ...(b.sp ?? {}), volley: t + 2 };
    if (m.enraged && t >= (b.sp?.chunk ?? 0)) {
      b.sp = { ...(b.sp ?? {}), chunk: t + COLOSSUS.chunkEvery };
      const g = sidePoint(b.side, MAP.wallOut, 0);
      this.specials.throwRock(m.x, m.z, m.y + COLOSSUS.height, g.x, 0, g.z, b.side, t, 1.6, { radius: COLOSSUS.chunkRadius, damage: COLOSSUS.chunkDamage, gate: COLOSSUS.chunkGateDamage, kind: 'CHUNK_THROW' });
    }
    // Stomp: players around its feet are thrown off.
    const atFeet = players.filter((p) => Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < COLOSSUS.stompRadius && p.sim.state.y < m.y + 1.5);
    if (atFeet.length > 0 && t >= (b.stompReady ?? 0)) {
      b.stompReady = t + COLOSSUS.stompEvery * rush;
      this.ctx.flash?.('QUAKE', '', m.x, m.z);
      for (const p of atFeet) this.hurt(p, COLOSSUS.stompDamage, m.x, m.z, t, 10, 0.8);
      // Phase 2+: the stomp sends rings of shock rolling outward.
      if ((m.phase || 1) >= 2) {
        const cx = m.x;
        const cz = m.z;
        BOSS_FX.colossusRings.forEach((r, k) => {
          this.specials.schedule(t + 0.35 * (k + 1), (tt) => {
            this.ctx.flash?.('SHOCK_RING', '', cx, cz, cx, cz, 0, r);
            for (const p of players) {
              const d = Math.hypot(p.sim.state.x - cx, p.sim.state.z - cz);
              if (Math.abs(d - r) < 1.2 && p.sim.state.y < 1.5) this.hurt(p, BOSS_FX.colossusRingDamage, cx, cz, tt, 9, 0.4);
            }
          });
        });
      }
    }
    // Wind up a slam on the best target in reach (walls included).
    if (t >= (b.bossUntil ?? 0)) {
      let target: GamePlayer | null = null;
      let best: number = COLOSSUS.slamReach;
      for (const p of players) {
        if (p.state.downed || this.clings.has(p.id)) continue;
        const d = Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z);
        if (d < best) {
          best = d;
          target = p;
        }
      }
      if (target) {
        const ps = target.sim.state;
        b.slam = { x: ps.x, y: ps.y, z: ps.z, at: t + COLOSSUS.slamWind * rush };
        const e = this.ctx.spawnEffect?.('MARK', '', ps.x, ps.z, COLOSSUS.slamWind * rush);
        if (e) {
          e.y = ps.y;
          e.y2 = COLOSSUS.slamRadius;
        }
        return;
      }
      b.bossUntil = t + 0.5;
    }
    const goal = this.objective(b);
    if (goal.atTarget) this.siege(b, MONSTERS.COLOSSUS.gateDps * ((m.phase || 1) >= 3 ? BOSS_FX.colossusGateMul : 1), dt, t);
    else {
      m.state = 'WALK';
      this.moveToward(m, goal.x, goal.z, this.speed(b), dt);
    }
  }

  /** Hooked onto a giant's back: stay there (pulled to the nape) for a few seconds. */
  private updateClings(t: number): void {
    for (const [id, c] of this.clings) {
      const p = this.player(id);
      if (!p || p.state.downed || c.b.m.state === 'DIE' || t >= c.until) {
        this.clings.delete(id);
        continue;
      }
      const n = this.napePoint(c.b);
      const back = 0.9;
      p.state.hookX = n.x - Math.sin(c.b.m.yaw) * back;
      p.state.hookY = n.y - 1.2;
      p.state.hookZ = n.z - Math.cos(c.b.m.yaw) * back;
      p.state.hookUntil = t + 0.2;
    }
  }

  /** Dragon fireballs land: a blast where the ring was. */
  /** Thiên Đế áp chế: while it lives nobody flies (the kit carries it to the movement step). */
  private pinFlight(): void {
    const on = this.alive().some((b) => b.m.kind === 'THIEN_DE');
    for (const p of this.ctx.players) {
      const want = on && p.state.roundState === 'ACTIVE';
      if (kitPinned(p.state.kit) === want) continue;
      const kit = parseKit(p.state.kit);
      kit.pinned = want ? 1 : 0;
      p.state.kit = formatKit(kit);
    }
  }

  /** Hỏa Long's hit shuts you in a volcano: stuck where you are, burning (once per DRAGON_TRAP.every s). */
  private dragonTrap(p: GamePlayer, t: number): void {
    if (p.state.downed || this.immune(p) || this.god.has(p.id) || t < (this.trapReady.get(p.id) ?? 0)) return;
    this.trapReady.set(p.id, t + DRAGON_TRAP.every);
    const s = p.sim.state;
    p.state.hookX = s.x;
    p.state.hookY = s.y;
    p.state.hookZ = s.z;
    p.state.hookUntil = t + DRAGON_TRAP.seconds;
    p.state.stunUntil = Math.max(p.state.stunUntil || 0, t + DRAGON_TRAP.seconds);
    const e = this.ctx.spawnEffect?.('E_VOLCANO', p.id, s.x, s.z, DRAGON_TRAP.seconds);
    if (e) {
      e.y = s.y;
      e.y2 = DRAGON_TRAP.radius;
    }
    this.traps.push({ p, until: t + DRAGON_TRAP.seconds, next: t + 0.5 });
  }

  private updateTraps(t: number): void {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const tr = this.traps[i]!;
      if (t >= tr.until || tr.p.state.downed || tr.p.state.roundState !== 'ACTIVE') {
        this.traps.splice(i, 1);
        continue;
      }
      if (t < tr.next) continue;
      tr.next = t + 0.5;
      const s = tr.p.sim.state;
      this.hurt(tr.p, DRAGON_TRAP.dps * 0.5, s.x, s.z, t, 0, 0);
    }
  }

  private updateFireballs(t: number, players: readonly GamePlayer[]): void {
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const f = this.fireballs[i]!;
      if (t < f.at) continue;
      this.fireballs.splice(i, 1);
      this.ctx.flash?.('POP', '', f.x, f.z, f.x, f.z, 0, DRAGON.fireballRadius);
      if (f.gate !== undefined) this.breakGate(f.gate, 6);
      for (const p of players) {
        const ps = p.sim.state;
        if (Math.hypot(ps.x - f.x, ps.z - f.z) > DRAGON.fireballRadius || Math.abs(ps.y - f.y) > 2.5) continue;
        {
          this.hurt(p, DRAGON.fireballDamage, f.x, f.z, t, 9, 0.6);
          this.dragonTrap(p, t);
        }
      }
    }
  }

  /** Minotaur: chase, paw the ground (telegraph), charge in a straight line (smashes gates). */
  private minotaur(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    const rush = m.enraged ? ENRAGE.cooldownMul : 1;
    const prey = this.prey(b, players, 99, true);
    // Phase 3: spins its axe into a whirlwind that drags players in.
    b.sp ??= {};
    if ((m.phase || 1) >= 3 && b.bossPhase === 'CHASE' && t >= (b.sp.spin ?? t + 2)) {
      b.sp.spin = t + 9;
      b.sp.spinUntil = t + BOSS_FX.minotaurSpin;
      this.ctx.flash?.('AXE_SPIN', '', m.x, m.z, m.x, m.z, BOSS_FX.minotaurSpin, BOSS_FX.minotaurPull);
    } else if ((m.phase || 1) >= 3) b.sp.spin ??= t + 2;
    if (t < (b.sp.spinUntil ?? 0)) {
      m.state = 'ATTACK';
      m.yaw += dt * 14;
      if (prey) this.moveToward(m, prey.sim.state.x, prey.sim.state.z, this.speed(b) * 0.5, dt);
      m.yaw += dt * 14;
      for (const p of players) {
        if (p.state.downed) continue;
        const dx = m.x - p.sim.state.x;
        const dz = m.z - p.sim.state.z;
        const d = Math.hypot(dx, dz);
        if (d > BOSS_FX.minotaurPull || p.sim.state.y > 1.5) continue;
        p.sim.state.x += (dx / (d || 1)) * 3.5 * dt; // dragged in
        p.sim.state.z += (dz / (d || 1)) * 3.5 * dt;
        if (d < this.radius(b) + 1.6 && t >= (b.sp.spinHit ?? 0)) this.hurt(p, BOSS_FX.minotaurSpinDamage, m.x, m.z, t, 10, 0.5);
      }
      if (t >= (b.sp.spinHit ?? 0)) b.sp.spinHit = t + 0.5;
      return;
    }
    if (b.bossPhase === 'CHASE') {
      m.state = 'WALK';
      if (prey) this.moveToward(m, prey.sim.state.x, prey.sim.state.z, this.speed(b) * this.slowAt(b), dt);
      else {
        const goal = this.objective(b);
        if (goal.atTarget) this.siege(b, MONSTERS.MINOTAUR.gateDps, dt, t);
        else this.moveToward(m, goal.x, goal.z, this.speed(b) * this.slowAt(b), dt);
      }
      if (t >= (b.bossUntil ?? 0)) {
        b.bossPhase = 'WIND';
        b.bossUntil = t + MINOTAUR.windSeconds * rush;
        const g = sidePoint(b.side, MAP.wallOut, 0);
        const tx = prey ? prey.sim.state.x : g.x;
        const tz = prey ? prey.sim.state.z : g.z;
        b.chargeYaw = Math.atan2(tx - m.x, tz - m.z);
        m.yaw = b.chargeYaw;
      }
    } else if (b.bossPhase === 'WIND') {
      m.state = 'ATTACK';
      if (t >= (b.bossUntil ?? 0)) {
        b.bossPhase = 'CHARGE';
        b.bossUntil = t + MINOTAUR.chargeSeconds;
        b.hitIds = new Set();
        this.ctx.flash?.('QUAKE', '', m.x, m.z);
      }
    } else {
      m.state = 'CHARGE';
      const yaw = b.chargeYaw ?? 0;
      m.x += Math.sin(yaw) * MINOTAUR.chargeSpeed * dt;
      m.z += Math.cos(yaw) * MINOTAUR.chargeSpeed * dt;
      for (const p of players) {
        if (b.hitIds?.has(p.id) || !this.reachable(b, p)) continue;
        if (Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) > this.radius(b) + 0.6) continue;
        b.hitIds?.add(p.id);
        this.hurt(p, MINOTAUR.damage, m.x, m.z, t, MINOTAUR.knock, 1);
      }
      // Rammed the castle: the gate on that side takes a big hit if it was in the way.
      const bx = m.x;
      const bz = m.z;
      this.confine(b);
      const blocked = Math.hypot(bx - m.x, bz - m.z) > 0.01;
      if (blocked) {
        const side = Math.abs(bz) >= Math.abs(bx) ? (bz < 0 ? 0 : 2) : bx > 0 ? 1 : 3;
        if (Math.abs(sideFrame(side, m.x, m.z).l) < 4) {
          this.breakGate(side, MINOTAUR.gateDamage);
          this.ctx.flash?.('GATE_HIT', '', m.x, m.z);
        }
      }
      const lim = MAP.half - 1;
      m.x = Math.max(-lim, Math.min(lim, m.x));
      m.z = Math.max(-lim, Math.min(lim, m.z));
      if (t >= (b.bossUntil ?? 0) || blocked) {
        // Phase 2+: up to three charges in a row (stunned itself if it hit a wall).
        b.sp ??= {};
        b.sp.charges = (b.sp.charges ?? 0) + 1;
        if (blocked && (m.phase || 1) >= 2) b.stunUntil = t + 1.2;
        if ((m.phase || 1) >= 2 && !blocked && b.sp.charges < BOSS_FX.minotaurCharges && prey) {
          b.bossPhase = 'WIND';
          b.bossUntil = t + 0.35;
          b.chargeYaw = Math.atan2(prey.sim.state.x - m.x, prey.sim.state.z - m.z);
          m.yaw = b.chargeYaw;
        } else {
          b.sp.charges = 0;
          b.bossPhase = 'CHASE';
          b.bossUntil = t + MINOTAUR.chaseSeconds * rush;
        }
      }
    }
  }

  /** Vua Slime: creeps toward players or its gate; every few seconds hops onto someone and slams. */
  private slimeKing(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    const rush = m.enraged ? ENRAGE.cooldownMul : 1;
    const prey = this.prey(b, players, 30, true);
    if (b.bossPhase === 'HOP') {
      const f = Math.min(1, 1 - ((b.bossUntil ?? t) - t) / SLIME_KING.hopSeconds);
      m.x = (b.hopFromX ?? m.x) + ((b.hopToX ?? m.x) - (b.hopFromX ?? m.x)) * f;
      m.z = (b.hopFromZ ?? m.z) + ((b.hopToZ ?? m.z) - (b.hopFromZ ?? m.z)) * f;
      m.y = Math.sin(f * Math.PI) * SLIME_KING.hopHeight;
      m.state = 'ATTACK';
      if (f >= 1) {
        m.y = 0;
        this.ctx.flash?.('QUAKE', '', m.x, m.z);
        for (const p of players) {
          if (this.reachable(b, p) && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < SLIME_KING.slamRadius) this.hurt(p, SLIME_KING.damage, m.x, m.z, t, SLIME_KING.knock, 0.8);
        }
        const { r, l } = sideFrame(b.side, m.x, m.z);
        if (!b.inside && r < MAP.wallOut + 4 && Math.abs(l) < 4) this.breakGate(b.side, 8);
        b.bossPhase = 'CHASE';
        b.bossUntil = t + SLIME_KING.hopEvery * rush;
      }
      return;
    }
    m.state = 'WALK';
    const goal = this.objective(b);
    const tx = prey ? prey.sim.state.x : goal.x;
    const tz = prey ? prey.sim.state.z : goal.z;
    if (!prey && goal.atTarget) this.siege(b, MONSTERS.SLIME_KING.gateDps, dt, t);
    else this.moveToward(m, tx, tz, this.speed(b) * this.slowAt(b), dt);
    if (t >= (b.bossUntil ?? 0)) {
      b.bossPhase = 'HOP';
      b.bossUntil = t + SLIME_KING.hopSeconds;
      b.hopFromX = m.x;
      b.hopFromZ = m.z;
      const dx = tx - m.x;
      const dz = tz - m.z;
      const d = Math.hypot(dx, dz);
      const k = d > 7 ? 7 / d : 1;
      b.hopToX = m.x + dx * k;
      b.hopToZ = m.z + dz * k;
    }
  }

  private spawnMinions(b: MonsterBrain, kind: MonsterKind, count: number, t: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const s = this.spawn(kind, t, 1 + this.state.wave * 0.1, b.side, { x: b.m.x + Math.cos(a) * 2.2, z: b.m.z + Math.sin(a) * 2.2 });
      s.inside = b.inside;
    }
  }

  /** Phân thân: an elite splits into smaller (plain) copies of itself. */
  private splitInto(b: MonsterBrain, t: number): void {
    for (let i = 0; i < ELITE_FX.splitCount; i++) {
      const a = (i / ELITE_FX.splitCount) * Math.PI * 2 + 0.6;
      const c = this.spawn(b.m.kind as MonsterKind, t, 1, b.side, { x: b.m.x + Math.cos(a) * 1.4, z: b.m.z + Math.sin(a) * 1.4 });
      c.inside = b.inside;
      c.m.maxHp = c.m.hp = Math.max(1, Math.round(b.m.maxHp * ELITE_FX.splitHp));
    }
  }

  /** Bóng tối: stumble around aimlessly. */
  /** Tru Trăng: run straight away from the howl. */
  private flee(b: MonsterBrain, dt: number): void {
    const m = b.m;
    const dx = m.x - (b.fearX ?? 0);
    const dz = m.z - (b.fearZ ?? 0);
    const d = Math.hypot(dx, dz) || 1;
    m.x += (dx / d) * this.speed(b) * 1.1 * dt;
    m.z += (dz / d) * this.speed(b) * 1.1 * dt;
    m.yaw = Math.atan2(dx, dz);
    m.state = 'WALK';
  }

  private wander(b: MonsterBrain, dt: number): void {
    const m = b.m;
    b.wanderYaw += Math.sin(m.id * 7.3 + m.x) * 2 * dt;
    m.x += Math.sin(b.wanderYaw) * this.speed(b) * 0.5 * dt;
    m.z += Math.cos(b.wanderYaw) * this.speed(b) * 0.5 * dt;
    m.yaw = b.wanderYaw;
    m.state = 'WALK';
  }

  // --- damage ----------------------------------------------------------------------------------

  /**
   * Damage a monster. `fromX/Z` (weapon hits) lets shields block frontal hits; `magic` (elements,
   * skills) and `ult` skip that; ultimates do not refill rage.
   */
  private damage(b: MonsterBrain, amount: number, by: GamePlayer, t: number, opts: DamageOpts = {}): void {
    const m = b.m;
    if (m.state === 'DIE') return;
    let dmg = amount;
    if (kitPinned(by.state.kit)) dmg *= TD_PRESSURE.damage; // Thiên Đế áp chế
    if (b.elite === 'ARMOR' && !opts.pierceArmor) dmg *= ELITE.armorMul;
    if ((b.vulnerableUntil ?? 0) > t) dmg *= 1.25; // U Minh 3: nguyền
    if (NAPE[m.kind as MonsterKind] && opts.weapon && this.napeHit(b, by)) {
      dmg *= NAPE[m.kind as MonsterKind]!.mul;
      opts = { ...opts, crit: true };
      const n = this.napePoint(b);
      this.ctx.flash?.('NAPE', by.id, n.x, n.z, n.x, n.z, n.y, n.y);
    }
    if (b.elite === 'CLOAK' && (b.sp?.cloak ?? 0) > t && !opts.ult) dmg *= ELITE_FX.cloakMul;
    dmg *= this.specials.damageMul(b, t, opts.fromX !== undefined && opts.fromZ !== undefined ? { x: opts.fromX, z: opts.fromZ } : undefined, opts.ult === true);
    if (dmg <= 0) return;
    // Pháp Sư Hắc Ám's ward soaks damage first.
    if ((b.ward ?? 0) > 0) {
      const soak = Math.min(b.ward!, dmg);
      b.ward! -= soak;
      dmg -= soak;
      m.hitAt = t;
      if (dmg <= 0) return;
    }
    if (m.kind === 'SHIELD' && opts.fromX !== undefined && opts.fromZ !== undefined && !opts.magic && !opts.ult && !opts.pierceArmor) {
      // Hiệp sĩ khiên: blocks what comes from the front — go around!
      const ax = opts.fromX - m.x;
      const az = opts.fromZ - m.z;
      const ad = Math.hypot(ax, az) || 1;
      const front = Math.acos(Math.max(-1, Math.min(1, (ax * Math.sin(m.yaw) + az * Math.cos(m.yaw)) / ad)));
      if (front < SHIELD_AI.frontArc) dmg *= SHIELD_AI.frontMul;
    }
    const dealt = Math.min(m.hp, dmg);
    m.hp -= dealt;
    this.relics.onDamage(b, by, dealt);
    m.hitAt = t;
    m.crit = opts.crit === true;
    if (!opts.ult) by.state.rage = Math.min(1, by.state.rage + dealt / RAGE_DAMAGE);
    if (opts.weapon && b.elite === 'THORNS' && t >= (this.thornsAt.get(by.id) ?? 0)) {
      // Phản đòn: part of the hit comes back.
      this.thornsAt.set(by.id, t + 0.4);
      this.ctx.flash?.('THORNS', by.id, m.x, m.z, by.sim.state.x, by.sim.state.z);
      this.hurt(by, Math.min(ELITE_FX.thornsMax, Math.max(1, dealt * ELITE_FX.thorns)), m.x, m.z, t, 0, 0);
    }
    if (opts.weapon) {
      this.cardEffects(b, by, dealt, t);
      this.gemHit(b, by, dealt, t);
      this.elements.onWeaponHit(b, by, t);
      this.classes.onHit(b, by, dealt, opts.crit === true, t);
      if (m.state === 'DIE') return; // a class passive finished it off
    }
    if (isBoss(m.kind)) this.addPoints(by.id, dealt * DRAGON.pointsPerHp);
    if (m.kind === 'SLIME_KING' && m.hp > 0) {
      const due = m.hp < m.maxHp / 3 ? 2 : m.hp < (m.maxHp * 2) / 3 ? 1 : 0;
      while ((b.splits ?? 0) < due) {
        b.splits = (b.splits ?? 0) + 1;
        this.spawnMinions(b, 'SLIME', SLIME_KING.splitCount, t);
      }
    }
    // Boss phases (66% / 33%): faster, new attacks, bigger; each change calls for help once.
    if (isBoss(m.kind) && m.hp > 0) {
      const ph = bossPhase(m.hp, m.maxHp);
      if (ph > (m.phase || 1)) {
        m.phase = ph;
        m.enraged = true;
        this.ctx.flash?.('ENRAGE', '', m.x, m.z, m.x, m.z, ph, 0);
        this.banner(`⚠ ${(BOSS_NAMES[m.kind as MonsterKind] ?? 'BOSS').toUpperCase()} — ${PHASE_NAMES[ph - 1]!.toUpperCase()}!`, t, 2.5);
        this.spawnMinions(b, m.kind === 'DRAGON' ? 'BAT' : m.kind === 'THIEN_DE' ? 'MIMIC' : m.kind === 'THIEN_KIEP' ? 'SKULL' : m.kind === 'SPIDER_QUEEN' ? 'SPIDERLING' : m.kind === 'WOLF_KING' ? 'WOLF' : 'SKELETON', ENRAGE.minions, t);
      }
    }
    if (m.hp > 0) return;
    // Bất khuất: gets back up once.
    // Đêm Xác Sống: the dead get back up too (after a moment on the ground).
    if ((b.elite === 'UNDYING' || b.sp?.undead) && !b.sp?.revived) {
      b.sp = { ...(b.sp ?? {}), revived: 1 };
      m.hp = Math.round(m.maxHp * (b.sp.undead ? WOLF_PACK.undeadHp : ELITE_FX.undyingHp));
      b.stunUntil = t + (b.sp.undead ? WOLF_PACK.undeadDelay : 0.8);
      this.ctx.flash?.('UNDYING', '', m.x, m.z);
      return;
    }
    m.state = 'DIE';
    m.fx = '';
    b.removeAt = t + DIE_SECONDS;
    this.noteDeath(b, t);
    this.relics.onKill(by, b, t);
    this.kills.set(by.id, (this.kills.get(by.id) ?? 0) + 1);
    {
      const kit = parseKit(by.state.kit);
      kit.kills = this.kills.get(by.id) ?? 0;
      by.state.kit = formatKit(kit);
    }
    this.specials.onDeath(b, t);
    this.lords.onDeath(b, t);
    // Ngọc Độc: a monster dying of poison passes it on.
    if ((b.poisonUntil ?? 0) > t && (b.poisonStacks ?? 0) > 0) {
      for (const o of this.alive()) {
        if (o === b || Math.hypot(o.m.x - m.x, o.m.z - m.z) > GEM_FX.poisonSpread) continue;
        o.poisonStacks = Math.min(GEM_FX.poisonMax, (o.poisonStacks ?? 0) + Math.ceil((b.poisonStacks ?? 1) / 2));
        o.poisonUntil = t + GEM_FX.poisonSeconds;
        o.poisonBy = b.poisonBy ?? by;
      }
    }
    this.comboKill(by, t);
    this.classes.onKill(b, by, t);
    // Bùng Nổ: your kills blow up (not the ones a blast caused: no endless chains).
    const blast = parsePerks(by.state.perks).BLAST ?? 0;
    if (blast > 0 && !opts.blast) {
      this.ctx.flash?.('EXPLODE', by.id, m.x, m.z);
      const radius = ELEMENTAL.blastRadius + blast * 0.6;
      for (const o of this.alive()) {
        if (Math.hypot(o.m.x - m.x, o.m.z - m.z) > radius + this.radius(o)) continue;
        this.damage(o, ELEMENTAL.blastDamage * blast, by, t, { magic: true, blast: true });
      }
    }
    if (b.leader) this.banner(`★ ĐÃ HẠ THỦ LĨNH! ★`, t, 2);
    if (isBoss(m.kind)) this.banner(`★ ĐÃ HẠ ${(BOSS_NAMES[m.kind as MonsterKind] ?? 'BOSS').toUpperCase()}!`, t, 3);
    if (m.kind === 'SLIME_KING') this.spawnMinions(b, 'SLIME', SLIME_KING.deathSplit, t);
    if (b.elite === 'SPLIT') this.splitInto(b, t);
    if (m.kind === 'BOMBER' || b.elite === 'EXPLODE') this.explode(b, t, false, by);
    if (m.kind === 'COLOSSUS') {
      // Timber! It falls forward and crushes the monsters in front of it.
      const fx = Math.sin(m.yaw);
      const fz = Math.cos(m.yaw);
      this.ctx.flash?.('COLOSSUS_FALL', '', m.x, m.z, m.x + fx * COLOSSUS.fallLength, m.z + fz * COLOSSUS.fallLength);
      for (const o of this.alive()) {
        const ox = o.m.x - m.x;
        const oz = o.m.z - m.z;
        const along = ox * fx + oz * fz;
        if (along < 0 || along > COLOSSUS.fallLength || Math.abs(ox * fz - oz * fx) > 2.5 + this.radius(o)) continue;
        this.damage(o, COLOSSUS.fallDamage, by, t, { magic: true, ult: true });
      }
    }
    if (isBoss(m.kind)) {
      this.addPoints(by.id, DRAGON.killBonus);
      this.bossKills++;
      for (const pl of this.ctx.players) if (pl.state.roundState === 'ACTIVE') pl.state.gold += GOLD.boss;
      const n = this.ctx.players.length;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const tier = this.ctx.rng() < 0.35 + this.bossKills * 0.15 ? ULT_TIER : ULT_TIER - 1;
        this.drop(m.x + Math.cos(a) * 2.5, m.z + Math.sin(a) * 2.5, tier, t);
      }
      return;
    }
    this.addPoints(by.id, MONSTERS[m.kind as MonsterKind].points * (b.elite ? ELITE.pointsMul : 1));
    // Gold for every kill; only wave leaders (and bosses) still drop weapons.
    this.dropGold(m.x, m.z, (GOLD.value[m.kind] ?? 1) * (b.elite ? GOLD.eliteMul : 1) + (b.leader ? GOLD.leader : 0), t);
    if (b.leader) this.drop(m.x, m.z, Math.max(1, rollRarity(this.state.wave + 4, this.ctx.rng())), t);
  }

  /** Hút Máu / Băng Giá / Lửa Thiêu / Sấm Truyền on a weapon hit. */
  private cardEffects(b: MonsterBrain, by: GamePlayer, dealt: number, t: number): void {
    const perks = parsePerks(by.state.perks);
    const vamp = perks.VAMP ?? 0;
    if (vamp > 0 && !by.state.downed) {
      const heal = ELEMENTAL.vampPerHit * vamp * this.classes.vampMul(by, t);
      const acc = (this.regen.get(by.id) ?? 0) + heal;
      const whole = Math.floor(acc);
      this.regen.set(by.id, acc - whole);
      by.state.hp = Math.min(this.maxHp(by), by.state.hp + whole);
      if (vamp >= PERK_MAX && whole > 0) {
        for (const o of this.ctx.players) {
          if (o === by || o.state.downed || Math.hypot(o.sim.state.x - by.sim.state.x, o.sim.state.z - by.sim.state.z) > 6) continue;
          o.state.hp = Math.min(this.maxHp(o), o.state.hp + whole);
        }
      }
    }
  }

  /** Burning damage over time, frost / fire status on the models. */
  private statusTick(dt: number, t: number): void {
    for (const b of this.alive()) {
      if (t < b.burnUntil && b.burnBy) this.damage(b, b.burnDps * dt, b.burnBy, t, { magic: true });
      else b.burnDps = 0;
      if (b.m.state === 'DIE') continue;
      if (b.elite === 'REGEN' && b.m.hp < b.m.maxHp) b.m.hp = Math.min(b.m.maxHp, b.m.hp + b.m.maxHp * ELITE_FX.regen * dt);
      if (b.elite === 'CLOAK') {
        b.sp ??= {};
        if (t >= (b.sp.cloakNext ?? 0)) {
          b.sp.cloakNext = t + ELITE_FX.cloakEvery;
          b.sp.cloak = t + ELITE_FX.cloakFor;
        }
      }
      const poisoned = t < (b.poisonUntil ?? 0) && b.poisonBy;
      if (poisoned) this.damage(b, GEM_FX.poisonDps * (b.poisonStacks ?? 1) * dt * (1 + this.state.wave * 0.1), b.poisonBy!, t, { magic: true });
      else b.poisonStacks = 0;
      if (b.m.state === 'DIE') continue;
      b.m.fx = b.elite === 'CLOAK' && (b.sp?.cloak ?? 0) > t ? 'C' : (b.ward ?? 0) > 0 || b.sp?.immune ? 'W' : t < b.stunUntil && b.frostUntil > t ? 'F' : t < b.burnUntil ? 'B' : poisoned ? 'P' : t < b.frostUntil ? 'S' : '';
    }
  }

  /** Sửa cổng: defenders standing at a damaged gate with no monsters close by patch it up. */
  private repairGates(dt: number, t: number, players: readonly GamePlayer[]): void {
    const st = this.state;
    for (let side = 0; side < 4; side++) {
      const hp = st.gates[side] ?? 0;
      if (hp >= st.gateMax) continue;
      const g = sidePoint(side, (MAP.wallIn + MAP.wallOut) / 2, 0);
      const fixers = players.filter((p) => Math.hypot(p.sim.state.x - g.x, p.sim.state.z - g.z) < REPAIR.radius && p.sim.state.y < 1);
      if (fixers.length === 0) continue;
      if (this.alive().some((b) => Math.hypot(b.m.x - g.x, b.m.z - g.z) < REPAIR.safeRadius)) continue;
      st.gates[side] = Math.min(st.gateMax, hp + REPAIR.perSecond * fixers.length * dt);
      for (const p of fixers) this.addPoints(p.id, REPAIR.pointsPerSecond * dt);
      if (Math.floor(t * 2) !== Math.floor((t - dt) * 2)) this.ctx.flash?.('REPAIR', fixers[0]!.id, g.x, g.z);
    }
  }

  /** Càn Khôn 5: the gate nearest (x, z) (not broken) gets back `frac` of its max. */
  private healGate(x: number, z: number, frac: number, by: GamePlayer): void {
    const st = this.state;
    let best = -1;
    let bestD = Infinity;
    for (let side = 0; side < 4; side++) {
      if ((st.gates[side] ?? 0) <= 0) continue;
      const g = sidePoint(side, (MAP.wallIn + MAP.wallOut) / 2, 0);
      const d = Math.hypot(g.x - x, g.z - z);
      if (d < bestD) {
        bestD = d;
        best = side;
      }
    }
    if (best < 0) return;
    st.gates[best] = Math.min(st.gateMax, (st.gates[best] ?? 0) + st.gateMax * frac);
    const g = sidePoint(best, (MAP.wallIn + MAP.wallOut) / 2, 0);
    this.ctx.flash?.('REPAIR', by.id, g.x, g.z);
  }

  /** Kill combo: kills close together keep it going; every 10 is worth a bonus. */
  private comboKill(p: GamePlayer, t: number): void {
    p.state.combo = t - p.state.comboAt <= COMBO.window ? p.state.combo + 1 : 1;
    p.state.comboAt = t;
    if (p.state.combo >= 10) this.addPoints(p.id, Math.floor(p.state.combo / 10) * COMBO.bonusPer10 * 10);
  }

  private banner(text: string, t: number, seconds: number): void {
    this.state.banner = text;
    this.state.bannerUntil = t + seconds;
  }

  /** Dies without a killer (fell into the pit, eaten by a shark). */
  private kill(b: MonsterBrain, t: number): void {
    if (b.m.state === 'DIE') return;
    b.m.hp = 0;
    b.m.state = 'DIE';
    b.removeAt = t + DIE_SECONDS;
    this.noteDeath(b, t);
    this.specials.onDeath(b, t);
    this.lords.onDeath(b, t);
    if (b.m.kind === 'BOMBER' || b.elite === 'EXPLODE') this.explode(b, t, false);
  }

  private drop(x: number, z: number, tier: number, t: number): void {
    const lim = MAP.half - 2;
    const drop = new WeaponPickup();
    drop.id = this.nextId++;
    drop.weapon = DROP_WEAPONS[Math.floor(this.ctx.rng() * DROP_WEAPONS.length)]!;
    drop.tier = tier;
    let px = Math.max(-lim, Math.min(lim, x));
    let pz = Math.max(-lim, Math.min(lim, z));
    // Not inside a wall: drops that land in the wall band slide out.
    const ring = Math.max(Math.abs(px), Math.abs(pz));
    if (ring > MAP.wallIn - 0.5 && ring < MAP.wallOut + 0.5) {
      const k = (MAP.wallOut + 0.8) / ring;
      px *= k;
      pz *= k;
    }
    drop.x = px;
    drop.z = pz;
    this.state.pickups.push(drop);
    this.pickupExpire.set(drop.id, t + CASTLE.pickupSeconds * (tier >= ULT_TIER - 1 ? 2 : 1));
  }

  /** A pending pickup is forgotten once it is gone or the player walks away; a shop one when the break ends. */
  private dropStalePending(): void {
    for (const p of this.ctx.players) {
      const pend = parsePending(p.state.pendingWeapon);
      if (!pend) continue;
      if (pend.from === 'S') continue;
      const pk = this.state.pickups.find((x) => x.id === pend.ref);
      const s = p.sim.state;
      if (!pk || Math.hypot(s.x - pk.x, s.z - pk.z) > PENDING_REACH) {
        p.state.pendingWeapon = '';
        this.declined.add(`${p.id}:${pend.ref}`);
      }
    }
  }

  private pickups(players: readonly GamePlayer[], t: number): void {
    const list = this.state.pickups;
    for (let i = list.length - 1; i >= 0; i--) {
      const pk = list[i]!;
      if (!this.pickupExpire.has(pk.id)) this.pickupExpire.set(pk.id, t + CASTLE.pickupSeconds);
      if (t >= this.pickupExpire.get(pk.id)!) {
        list.splice(i, 1);
        continue;
      }
      const taker = players.find((p) => {
        const s = p.sim.state;
        if (Math.hypot(s.x - pk.x, s.z - pk.z) >= CASTLE.pickupRadius || s.y > 1) return false;
        if (t < (this.swapReady.get(p.id) ?? 0) || p.state.pendingWeapon !== '' || this.declined.has(`${p.id}:${pk.id}`)) return false;
        // New weapons go into the bag; an owned one is only taken if this copy is better.
        const owned = parseShop(p.state.bag).find((b) => b?.weapon === pk.weapon);
        return !owned || pk.tier > owned.tier;
      });
      if (!taker) continue;
      this.swapReady.set(taker.id, t + 1.5);
      if (this.offerWeapon(taker, pk.weapon as WeaponId, pk.tier, `P${pk.id}`) === 'taken') list.splice(i, 1);
    }
  }

  // --- ultimates / skills ----------------------------------------------------------------------

  private ultimate(kind: PerkId, p: GamePlayer, power: number, t: number): void {
    const s = p.sim.state;
    const eye = s.y + 1;
    const near = (r: number) => this.alive().filter((b) => Math.hypot(b.m.x - s.x, b.m.z - s.z) <= r + this.radius(b));
    switch (kind) {
      case 'POWER':
        this.ctx.flash?.('QUAKE', p.id, s.x, s.z);
        for (const b of near(ULT.quakeRadius)) {
          if (Math.abs(this.centerY(b) - eye) > 3) continue;
          this.damage(b, ULT.quakeDamage * power, p, t, { ult: true });
          const dx = b.m.x - s.x;
          const dz = b.m.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          if (!isBoss(b.m.kind)) {
            b.m.x += (dx / d) * 2.5;
            b.m.z += (dz / d) * 2.5;
          }
        }
        break;
      case 'HASTE':
        for (let i = 0; i < ULT.fanShots; i++) {
          const a = s.yaw + (i / ULT.fanShots) * Math.PI * 2;
          const fx = Math.sin(a);
          const fz = Math.cos(a);
          let best: MonsterBrain | null = null;
          let bestT: number = ULT.fanRange;
          for (const b of this.alive()) {
            const dx = b.m.x - s.x;
            const dz = b.m.z - s.z;
            const along = dx * fx + dz * fz;
            if (along < 0 || along > bestT || Math.abs(dx * fz - dz * fx) > this.radius(b) + 0.5) continue;
            best = b;
            bestT = along;
          }
          this.ctx.flash?.('SHOT', p.id, s.x, s.z, s.x + fx * bestT, s.z + fz * bestT, eye, best ? this.centerY(best) : eye);
          if (best) this.damage(best, ULT.fanDamage * power, p, t, { ult: true });
        }
        break;
      case 'REACH':
        for (const b of near(ULT.rainRange)) {
          this.ctx.flash?.('SHOT', p.id, s.x, s.z, b.m.x, b.m.z, eye + 6, this.centerY(b));
          this.damage(b, ULT.rainDamage * power, p, t, { ult: true });
        }
        break;
      case 'CRIT':
        for (const b of [...this.alive()].sort((a, c) => c.m.hp - a.m.hp).slice(0, ULT.boltTargets)) {
          this.ctx.flash?.('BOLT', p.id, b.m.x, b.m.z);
          this.damage(b, ULT.boltDamage * power, p, t, { ult: true });
        }
        break;
      default:
        break;
    }
  }

  private bounce(from: MonsterBrain, count: number, dmg: number, p: GamePlayer, t: number): void {
    const hit = new Set<MonsterBrain>([from]);
    let cur = from;
    for (let i = 0; i < count; i++) {
      let next: MonsterBrain | null = null;
      let best: number = SKILL.bounceRange;
      for (const b of this.alive()) {
        if (hit.has(b)) continue;
        const d = Math.hypot(b.m.x - cur.m.x, b.m.z - cur.m.z);
        if (d < best) {
          best = d;
          next = b;
        }
      }
      if (!next) return;
      this.ctx.flash?.('SHOT', p.id, cur.m.x, cur.m.z, next.m.x, next.m.z, this.centerY(cur), this.centerY(next));
      this.damage(next, dmg, p, t, { magic: true });
      hit.add(next);
      cur = next;
    }
  }

  /** Lốc Kiếm (and Phong Ấn Sư's elemental ones). */
  private addTornado(owner: GamePlayer, x: number, z: number, dx: number, dz: number, damage: number, element: string): void {
    const len = SKILL.tornadoSpeed * SKILL.tornadoSeconds;
    const tint = ['FIRE', 'ICE', 'THUNDER', 'WATER', 'WIND', 'EARTH', 'DARK'].indexOf(element) + 1;
    this.ctx.flash?.('TORNADO', owner.id, x, z, x + dx * len, z + dz * len, tint, 0);
    this.tornadoes.push({ owner, x, z, dx, dz, until: this.elapsed + SKILL.tornadoSeconds, damage, hit: new Set(), element });
  }

  private updateTornadoes(dt: number, t: number): void {
    for (let i = this.tornadoes.length - 1; i >= 0; i--) {
      const tw = this.tornadoes[i]!;
      tw.x += tw.dx * SKILL.tornadoSpeed * dt;
      tw.z += tw.dz * SKILL.tornadoSpeed * dt;
      for (const b of this.alive()) {
        if (b.m.y > 2.4 || Math.hypot(b.m.x - tw.x, b.m.z - tw.z) > SKILL.tornadoRadius + this.radius(b)) continue;
        if (!isBoss(b.m.kind)) {
          b.m.x += tw.dx * SKILL.tornadoSpeed * dt * 0.8;
          b.m.z += tw.dz * SKILL.tornadoSpeed * dt * 0.8;
        }
        if (tw.hit.has(b.m.id)) continue;
        tw.hit.add(b.m.id);
        this.damage(b, tw.damage, tw.owner, t, { magic: true });
        if (tw.element) this.classes.applyElement(tw.element, b, tw.owner, t, tw.x - tw.dx, tw.z - tw.dz);
      }
      if (t >= tw.until) this.tornadoes.splice(i, 1);
    }
  }

  /** Archer arrows in flight: they hit the first player they pass (step aside to dodge). */
  private updateArrows(dt: number, t: number, players: readonly GamePlayer[]): void {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i]!;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.z += a.vz * dt;
      // Into a wall: stuck there.
      if (this.solids.some((b) => a.x >= b.minX && a.x <= b.maxX && a.z >= b.minZ && a.z <= b.maxZ && a.y < b.top)) {
        this.arrows.splice(i, 1);
        continue;
      }
      const victim = players.find((p) => {
        const s = p.sim.state;
        return Math.hypot(s.x - a.x, s.z - a.z) < 0.55 && a.y > s.y && a.y < s.y + 1.6;
      });
      if (victim) {
        this.hurt(victim, ARCHER_AI.damage, a.x - a.vx, a.z - a.vz, t, 4, 0.2);
        this.arrows.splice(i, 1);
      } else if (t >= a.until || a.y < -1) this.arrows.splice(i, 1);
    }
  }

  // --- health ----------------------------------------------------------------------------------

  private hurt(p: GamePlayer, amount: number, fromX: number, fromZ: number, t: number, speed: number, stun: number): void {
    if (this.god.has(p.id)) return; // Sân thử: bất tử
    amount *= monsterDamageMul(this.state.wave);
    if (p.state.downed || t < (this.invulnUntil.get(p.id) ?? 0)) return;
    const kit = parseKit(p.state.kit);
    // Giáp: less damage from the second level.
    if (kit.armor > 0) amount *= 1 - ARMOR[kit.armor - 1]!.reduce;
    // Pháp Tướng takes part of every hit.
    if (hasAvatar(p.state.weaponTier, kit.armor, kit.lost)) amount *= 1 - AVATAR.reduce;
    // Khiên: blocks part of what comes from the front.
    if (kit.guard && (fromX !== p.sim.state.x || fromZ !== p.sim.state.z)) {
      const s0 = p.sim.state;
      const ax = fromX - s0.x;
      const az = fromZ - s0.z;
      const ad = Math.hypot(ax, az) || 1;
      const front = Math.acos(Math.max(-1, Math.min(1, (ax * Math.sin(s0.yaw) + az * Math.cos(s0.yaw)) / ad)));
      if (front < GUARD_ARC) {
        amount *= 1 - GUARDS[kit.guard].block;
        if (t >= (this.blockFx.get(p.id) ?? 0)) {
          this.blockFx.set(p.id, t + 0.3);
          this.ctx.flash?.('BLOCK', p.id, s0.x, s0.z, fromX, fromZ, s0.y + 1, 0);
          this.relics.onBlock(p, t);
        }
      }
    }
    // Khiên Phép soaks damage first.
    if (p.state.shield > 0) {
      const soak = Math.min(p.state.shield, Math.round(amount));
      p.state.shield -= soak;
      amount -= soak;
      if (p.state.shield <= 0) this.ctx.flash?.('SHATTER', p.id, p.sim.state.x, p.sim.state.z);
      if (amount <= 0) return;
    }
    // Riding: the mount takes the hit; when it gives out, you are thrown off.
    if (p.state.mount) {
      p.state.mountHp = Math.max(0, p.state.mountHp - Math.round(amount));
      if (p.state.mountHp <= 0) {
        this.ride(p, '');
        p.state.stunUntil = Math.max(p.state.stunUntil || 0, t + 1);
      }
      return;
    }
    this.hurtAt.set(p.id, t);
    p.state.hp = Math.max(0, p.state.hp - Math.round(amount));
    if (p.state.hp <= 0) {
      this.goDown(p, t);
      return;
    }
    const s = p.sim.state;
    const dx = s.x - fromX;
    const dz = s.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    // Bát Môn: with a gate open, nothing knocks, stuns or holds you.
    if (this.immune(p)) return;
    if (speed > 0) {
      s.vx = (dx / d) * speed;
      s.vz = (dz / d) * speed;
      s.vy = 5;
      s.grounded = false;
    }
    p.state.stunUntil = Math.max(p.state.stunUntil || 0, t + stun);
  }

  private goDown(p: GamePlayer, t: number): void {
    // Độ Kiếp Đan: once a wave, back up at once with half health (a moment untouchable).
    if (hasAcc(p.state.kit, 'PILL') && !this.pillUsed.has(p.id)) {
      this.pillUsed.add(p.id);
      p.state.hp = Math.max(1, Math.round(this.maxHp(p) * RELIC.pillHp));
      this.invulnUntil.set(p.id, t + 1.5);
      this.ctx.flash?.('UNDYING', p.id, p.sim.state.x, p.sim.state.z);
      this.banner(`💊 ${p.state.nickname} ĐỘ KIẾP — đứng dậy!`, t, 2);
      return;
    }
    this.ride(p, '');
    p.state.downed = true;
    p.state.hp = 0;
    p.state.revive = 0;
    p.state.stunUntil = t + 9999;
    p.state.rage = 0;
    p.state.hookUntil = 0;
    this.downAt.set(p.id, t);
    this.downs.set(p.id, (this.downs.get(p.id) ?? 0) + 1);
    const s = p.sim.state;
    s.vx = s.vz = 0;
  }

  private standUp(p: GamePlayer, hp: number, t: number): void {
    p.state.downed = false;
    p.state.revive = 0;
    p.state.hp = hp;
    p.state.stunUntil = t;
    this.hurtAt.set(p.id, t);
    // Just back up: a few seconds of protection (a golden bubble shows it).
    this.invulnUntil.set(p.id, t + REVIVE_INVULN);
    this.ctx.spawnEffect?.('IFRAME', p.id, p.sim.state.x, p.sim.state.z, REVIVE_INVULN);
  }

  private health(dt: number, t: number, active: readonly GamePlayer[]): void {
    for (const p of active) {
      const s = p.sim.state;
      if (s.y < -3) {
        const sp = castleSpawn(p.state.slot);
        p.sim.reset(sp.x, sp.z, sp.yaw);
        this.hurt(p, PLAYER_HP.fall, sp.x, sp.z + 1, t, 0, 0.3);
        continue;
      }
      if (!p.state.downed) {
        if (t - (this.hurtAt.get(p.id) ?? -99) > PLAYER_HP.regenDelay && p.state.hp < this.maxHp(p)) {
          const acc = (this.regen.get(p.id) ?? 0) + PLAYER_HP.regenPerSecond * dt;
          const whole = Math.floor(acc);
          this.regen.set(p.id, acc - whole);
          if (whole > 0) p.state.hp = Math.min(this.maxHp(p), p.state.hp + whole);
        }
        continue;
      }
      const helper = active.find((o) => o !== p && !o.state.downed && Math.hypot(o.sim.state.x - s.x, o.sim.state.z - s.z) < PLAYER_HP.reviveRadius && Math.abs(o.sim.state.y - s.y) < 1.5);
      p.state.revive = helper ? p.state.revive + (dt / PLAYER_HP.reviveSeconds) * this.classes.reviveMul(helper) : Math.max(0, p.state.revive - dt * 0.5);
      if (p.state.revive >= 1) {
        this.standUp(p, PLAYER_HP.reviveHp, t);
        this.ctx.tryRescue?.(p.id);
        if (helper) this.addPoints(helper.id, 3);
        if (helper) this.relics.onRevive(helper);
        continue;
      }
      if (t - (this.downAt.get(p.id) ?? t) >= PLAYER_HP.autoReviveSeconds) {
        const sp = castleSpawn(p.state.slot);
        p.sim.reset(sp.x, sp.z, sp.yaw);
        this.standUp(p, PLAYER_HP.autoReviveHp, t);
        this.addPoints(p.id, -PLAYER_HP.downPenalty);
      }
    }
  }

  /** In the moat — or, on Đêm Cá Mập, close to its banks. */
  private sharkReach(x: number, z: number): boolean {
    if (inMoat(x, z, this.cw.bridgeUp)) return true;
    if (!this.sharkWave) return false;
    const r = Math.max(Math.abs(x), Math.abs(z));
    return r > MOAT.rIn - 2.5 && r < MOAT.rOut + 2.5;
  }

  private moatPrey(active: readonly GamePlayer[], t: number): MoatPrey[] {
    const out: MoatPrey[] = [];
    for (const p of active) {
      const s = p.sim.state;
      if (p.state.downed || s.y > 0.3 || !this.sharkReach(s.x, s.z)) continue;
      out.push({ x: s.x, z: s.z, bite: (fx, fz) => this.hurt(p, PLAYER_HP.shark, fx, fz, t, 10, 0.8) });
    }
    for (const b of this.alive()) {
      if (MONSTERS[b.m.kind as MonsterKind].fly || isBoss(b.m.kind) || b.m.state === 'BURROW' || !this.sharkReach(b.m.x, b.m.z)) continue;
      out.push({
        x: b.m.x, z: b.m.z,
        bite: () => {
          b.m.hp = Math.max(0, b.m.hp - (this.sharkWave ? 3 + b.m.maxHp * 0.25 : 3));
          b.m.hitAt = t;
          if (b.m.hp <= 0) this.kill(b, t);
        },
      });
    }
    return out;
  }

  // --- element field ---------------------------------------------------------------------------

  private readElementField(t: number): void {
    this.pillars = [];
    this.puddles = [];
    this.clones = [];
    this.ctx.match.effects.forEach((e) => {
      if (e.kind === 'PUDDLE') this.puddles.push({ x: e.x, z: e.z });
      else if (e.kind === 'CLONE') this.clones.push({ x: e.x, z: e.z });
      else if (e.kind === 'PILLAR') {
        this.pillars.push({ x: e.x, z: e.z });
        if (this.seenPillars.has(e.id)) return;
        this.seenPillars.add(e.id);
        const owner = this.player(e.owner);
        for (const b of this.alive()) {
          if (b.m.y > 2.4 || Math.hypot(b.m.x - e.x, b.m.z - e.z) > ELEMENT_FX.pillarRadius + this.radius(b) + 0.6) continue;
          if (owner) this.damage(b, PVE.pillarDamage, owner, t, { magic: true });
          b.stunUntil = Math.max(b.stunUntil, t + 0.8);
        }
      }
    });
  }

  private inMazeArea(b: MonsterBrain): boolean {
    const side = sideOf(b.m.x, b.m.z);
    if (parseTerrain(this.state.terrain)[side] !== 'MAZE') return false;
    const f = sideFrame(side, b.m.x, b.m.z);
    return f.r > CASTLE_MAZE.rows[CASTLE_MAZE.rows.length - 1]! - 2 && Math.abs(f.l) < CASTLE_MAZE.half + 2;
  }

  /**
   * Distance along the unit ray (dx, dy, dz) from (ox, oy, oz) to the first wall / tower / terrain
   * block, or `max`. The block the shooter stands on is ignored (shooting down off the wall).
   */
  private wallT(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
    let best = max;
    for (const b of this.solids) {
      if (ox >= b.minX && ox <= b.maxX && oz >= b.minZ && oz <= b.maxZ) continue; // under our feet / inside it
      const t = rayBox(ox, oy, oz, dx, dy, dz, b);
      if (t !== null && t > 0.05 && t < best) best = t;
    }
    return best;
  }

  /** Bots: can this player hit that monster from where they stand (no wall in between)? */
  canSee(p: GamePlayer, m: { x: number; y: number; z: number; kind: string }): boolean {
    const s = p.sim.state;
    const h = HEIGHT[m.kind as MonsterKind] ?? 1.4;
    return this.los(s.x, s.y + 1, s.z, m.x, m.y + Math.min(h / 2, 1.2), m.z);
  }

  /** Clear line from A to B (nothing solid in between)? */
  private los(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.5) return true;
    return this.wallT(ax, ay, az, dx / d, dy / d, dz / d, d) >= d - 0.05;
  }

  /** A walking monster in the moat water (not on a bridge) swims and cannot attack. */
  private monsterSwimming(b: MonsterBrain): boolean {
    return !MONSTERS[b.m.kind as MonsterKind].fly && !isBoss(b.m.kind) && b.m.y < 0.3 && inMoat(b.m.x, b.m.z, this.cw.bridgeUp);
  }

  /** Hedges and pillars stop walking monsters too (pushed out to the nearest face). */
  private terrainBlock(): void {
    if (this.terrainSolid.length === 0) return;
    for (const b of this.alive()) {
      if (MONSTERS[b.m.kind as MonsterKind].fly || b.m.state === 'BURROW' || b.m.kind === 'GHOST') continue;
      // Too big for the maze's lanes: titans, yetis and bosses crash straight through the hedges.
      if (this.radius(b) > CASTLE_MAZE.bigRadius && this.inMazeArea(b)) continue;
      const m = b.m;
      const rad = this.radius(b) * 0.8;
      for (const box of this.terrainSolid) {
        if (m.x < box.minX - rad || m.x > box.maxX + rad || m.z < box.minZ - rad || m.z > box.maxZ + rad || m.y > box.top - 0.3) continue;
        const pushL = m.x - (box.minX - rad);
        const pushR = box.maxX + rad - m.x;
        const pushB = m.z - (box.minZ - rad);
        const pushF = box.maxZ + rad - m.z;
        const k = Math.min(pushL, pushR, pushB, pushF);
        if (k === pushL) m.x = box.minX - rad;
        else if (k === pushR) m.x = box.maxX + rad;
        else if (k === pushB) m.z = box.minZ - rad;
        else m.z = box.maxZ + rad;
      }
    }
  }

  /** Cầu Kéo: someone standing at a winch for WINCH.pull seconds raises (or lowers) that bridge. */
  private updateWinches(dt: number, t: number, players: readonly GamePlayer[]): void {
    const terrain = parseTerrain(this.state.terrain);
    let changed = false;
    for (let side = 0; side < 4; side++) {
      if (terrain[side] !== 'DRAWBRIDGE') continue;
      const w = winchPoint(side);
      const pulling = players.some((p) => !p.state.downed && p.sim.state.y < 0.6 && Math.hypot(p.sim.state.x - w.x, p.sim.state.z - w.z) < WINCH.reach);
      const held = pulling ? (this.winchHeld[side] ?? 0) + dt : 0;
      this.winchHeld[side] = held;
      const up = this.cw.bridgeUp[side] === 1;
      if (held >= WINCH.pull) {
        this.winchHeld[side] = -2; // let go before pulling again
        this.cw.bridgeUp[side] = up ? 0 : 1;
        this.bridgeDown[side] = t + WINCH.upSeconds;
        changed = true;
        const g = sidePoint(side, (MOAT.rIn + MOAT.rOut) / 2, 0);
        this.ctx.flash?.('BRIDGE', '', g.x, g.z, w.x, w.z, up ? 0 : 1);
      } else if (up && t >= (this.bridgeDown[side] ?? 0)) {
        this.cw.bridgeUp[side] = 0;
        changed = true;
        const g = sidePoint(side, (MOAT.rIn + MOAT.rOut) / 2, 0);
        this.ctx.flash?.('BRIDGE', '', g.x, g.z, w.x, w.z, 0);
      }
    }
    if (changed) this.state.bridges = this.cw.bridgeUp.join('');
  }

  private pillarBlock(): void {
    for (const pl of this.pillars) {
      for (const b of this.alive()) {
        if (MONSTERS[b.m.kind as MonsterKind].fly) continue;
        const dx = b.m.x - pl.x;
        const dz = b.m.z - pl.z;
        const d = Math.hypot(dx, dz);
        const min = ELEMENT_FX.pillarRadius + this.radius(b);
        if (d >= min) continue;
        const nx = d > 1e-3 ? dx / d : 1;
        const nz = d > 1e-3 ? dz / d : 0;
        b.m.x = pl.x + nx * min;
        b.m.z = pl.z + nz * min;
      }
    }
  }

  private nearestClone(x: number, z: number, within: number): { x: number; z: number; d: number } | null {
    let best: { x: number; z: number; d: number } | null = null;
    for (const c of this.clones) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < within && (!best || d < best.d)) best = { ...c, d };
    }
    return best;
  }

  /** Keep walkers from stacking into one blob. */
  private separate(): void {
    const list = this.alive().filter((b) => b.m.kind !== 'DRAGON');
    const n = list.length;
    // Plain arrays (synced-state getters are slow in an n² loop); written back once at the end.
    if (this.sepX.length < n) {
      this.sepX = new Float64Array(n * 2);
      this.sepZ = new Float64Array(n * 2);
      this.sepR = new Float64Array(n * 2);
    }
    const xs = this.sepX;
    const zs = this.sepZ;
    const rs = this.sepR;
    let maxR = 0;
    for (let i = 0; i < n; i++) {
      const b = list[i]!;
      xs[i] = b.m.x;
      zs[i] = b.m.z;
      rs[i] = this.radius(b) * 0.72;
      if (rs[i]! > maxR) maxR = rs[i]!;
    }
    for (let i = 0; i < n; i++) {
      const ra = rs[i]!;
      const reach = ra + maxR;
      for (let j = i + 1; j < n; j++) {
        const dx = xs[j]! - xs[i]!;
        if (dx > reach || dx < -reach) continue;
        const dz = zs[j]! - zs[i]!;
        if (dz > reach || dz < -reach) continue;
        // Monsters crowd tightly (a mob piling up at the gate) but never fully overlap.
        const min = ra + rs[j]!;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / 2 / d;
        xs[i]! -= dx * push;
        zs[i]! -= dz * push;
        xs[j]! += dx * push;
        zs[j]! += dz * push;
      }
    }
    const lim = MAP.half - 0.5;
    for (let i = 0; i < n; i++) {
      const m = list[i]!.m;
      const x = Math.max(-lim, Math.min(lim, xs[i]!));
      const z = Math.max(-lim, Math.min(lim, zs[i]!));
      if (m.x !== x) m.x = x;
      if (m.z !== z) m.z = z;
    }
  }

  private addPoints(id: string, n: number): void {
    this.points.set(id, (this.points.get(id) ?? 0) + n);
  }
}
