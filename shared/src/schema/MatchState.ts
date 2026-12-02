import { schema, t } from '@colyseus/schema';

/** Synced per-player state. Kinematic fields mirror `CharacterState` so clients can reconcile. */
export const PlayerState = schema(
  {
    id: t.string(),
    nickname: t.string(),
    slot: t.uint8(),
    joinOrder: t.uint32(),
    isBot: t.boolean(),
    difficulty: t.string(),
    ready: t.boolean(),
    connected: t.boolean(),
    /** Still in the match (not eliminated). */
    alive: t.boolean().default(true),
    /** Per-round status: ACTIVE, FINISHED (passed the goal) or OUT (failed this round). */
    roundState: t.string().default('ACTIVE'),
    /** Team index for team games, -1 otherwise. */
    team: t.int8().default(-1),
    /** Game-specific number shown in HUD/results (e.g. reaction total ms, bridge row). */
    score: t.float32(),
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    vx: t.float32(),
    vy: t.float32(),
    vz: t.float32(),
    yaw: t.float32(),
    grounded: t.boolean(),
    /** Sequence number of the last input the server simulated for this player. */
    lastSeq: t.uint32(),
    /** Element mode: chosen element ('' = none) and timed statuses in round game time. */
    element: t.string(),
    elementReadyAt: t.float32(),
    stunUntil: t.float32(),
    hasteUntil: t.float32(),
    blindUntil: t.float32(),
    /** No-elimination mode: match points (rank points summed over rounds). */
    points: t.uint16(),
    /** Skill cards: owned levels ("BUNNY:2,LIFE:1"), current draft offer ("A,B,C"), lives left this round. */
    cards: t.string(),
    cardOffer: t.string(),
    lives: t.uint8(),
    /** Thủ Thành: weapon in hand ('' = fists). */
    weapon: t.string(),
    /** Thủ Thành: weapon rarity 0–3, weapon skill levels ("POWER:2"), card offer ("A,B,C"), rage 0–1. */
    weaponTier: t.uint8(),
    perks: t.string(),
    perkOffer: t.string(),
    rage: t.float32(),
    /** Thủ Thành: health, knocked down (waiting for a revive) and revive progress 0–1. */
    hp: t.uint8().default(100),
    /** Móc câu: pulled toward (hookX, hookY, hookZ) until hookUntil (game time). */
    hookUntil: t.float32(),
    /** Thủ Thành: kill combo and when it was last extended (game time). */
    combo: t.uint16(),
    /** Thủ Thành: gold, and this break's shop offer ("SWORD:1,GUN:0,-,LASER:2"). */
    gold: t.uint16(),
    /** Thủ Thành: monsters killed, armour level, shield ("42:2:R"; see parseKit). */
    kit: t.string().default(''),
    /** Weapons owned (up to BAG_SIZE, "SWORD:1,GUN:0"); 1–4 switches between them. */
    bag: t.string(),
    /** Túi đầy: a weapon waiting for "drop which one?" ("SWORD:2:S1" shop slot / "SWORD:2:P17" pickup id). */
    pendingWeapon: t.string(),
    /** Thức Tỉnh: awakened class ('' = none), the class card on offer, R skill ready at / active until (game time). */
    heroClass: t.string(),
    /** Khiên Phép: damage it still absorbs. */
    shield: t.uint8(),
    /** Thức Tỉnh: every class on offer this break ("ARCHMAGE,PALADIN"). */
    classOffer: t.string(),
    skillReady: t.float32(),
    skillUntil: t.float32(),
    /** Thú cưỡi: owned with levels ("WOLF:1,DRAGON:3", up to MOUNT_SLOTS), the one ridden now ('' = on foot), its health. */
    mounts: t.string(),
    mount: t.string(),
    mountHp: t.uint16(),
    /** Chiêu thú: the mount's skill is ready at (game time). */
    mountReady: t.float32(),
    /** Thủ Thành: element level 1–5 (the "Nâng Nguyên Tố" card). */
    elementLevel: t.uint8().default(1),
    /** Thủ Thành: holds a Đá Chuyển Hóa (may pick the element again this break). */
    elementRepick: t.boolean(),
    comboAt: t.float32(),
    hookX: t.float32(),
    hookY: t.float32(),
    hookZ: t.float32(),
    downed: t.boolean(),
    revive: t.float32(),
    /** Game-specific speed multiplier (zombies run faster), 1 = normal. */
    moveMul: t.float32().default(1),
    /** Picked Kenney character id ('' = slot default). */
    character: t.string(),
    /** Mid-air jumps used (mirrors CharacterState.airJumps for reconciliation). */
    airJumps: t.uint8(),
    /** Riding the dragon: target flight height (0 = not flying), for reconciliation. */
    flyY: t.float32(),
  },
  'PlayerState',
);
export type PlayerState = InstanceType<typeof PlayerState>;

export const RoundResultEntry = schema(
  {
    id: t.string(),
    nickname: t.string(),
    rank: t.uint8(),
    passed: t.boolean(),
    eliminated: t.boolean(),
    detail: t.string(),
    /** Points gained this round (no-elimination mode). */
    gained: t.uint8(),
  },
  'RoundResultEntry',
);
export type RoundResultEntry = InstanceType<typeof RoundResultEntry>;

/**
 * One element effect in the world. Lasting ones (PILLAR, PUDDLE, CLONE) affect play; the others are
 * short flashes kept briefly so clients can draw them. (x2, z2) is a second point (SWAP/BLINK origin).
 */
export const ElementEffect = schema(
  {
    id: t.uint32(),
    kind: t.string(),
    owner: t.string(),
    slot: t.uint8(),
    x: t.float32(),
    z: t.float32(),
    x2: t.float32(),
    /** 3D shots (Thủ Thành): absolute start/end heights; 0/0 = use y. */
    y1: t.float32(),
    y2: t.float32(),
    z2: t.float32(),
    y: t.float32(),
    yaw: t.float32(),
    start: t.float32(),
    until: t.float32(),
  },
  'ElementEffect',
);
export type ElementEffect = InstanceType<typeof ElementEffect>;

export const RlglState = schema({ light: t.string(), songProgress: t.float32() }, 'RlglState');
export type RlglState = InstanceType<typeof RlglState>;

/** Tile values: 0 unknown, 1 broken, 2 revealed safe. Index = row * 2 + side. */
export const BridgeState = schema({ rows: t.uint8(), tiles: t.array('uint8') }, 'BridgeState');
export type BridgeState = InstanceType<typeof BridgeState>;

/** Sàn Sụp tile states (0 solid, 1 cracking, 2 gone), index = (layer*rows + row)*cols + col. */
export const CollapseState = schema({ tiles: t.array('uint8') }, 'CollapseState');
export type CollapseState = InstanceType<typeof CollapseState>;

/** Mê Cung: maze seed (clients rebuild the same walls) and the minotaur. */
export const MazeState = schema(
  { seed: t.uint32(), mx: t.float32(), mz: t.float32(), myaw: t.float32(), active: t.boolean() },
  'MazeState',
);
export type MazeState = InstanceType<typeof MazeState>;

/** Cửa Thần: revealed door states (0 unknown, 1 fake, 2 real), index = row * perRow + door. */
export const DoorsState = schema({ tiles: t.array('uint8') }, 'DoorsState');
export type DoorsState = InstanceType<typeof DoorsState>;

/** Sơn Lãnh Thổ: owner of each floor cell (0 = nobody, else slot + 1). */
export const PaintState = schema({ cells: t.array('uint8') }, 'PaintState');
export type PaintState = InstanceType<typeof PaintState>;

/** Vượt Biển Cá Mập: shark positions (server-driven). */
export const SharkFin = schema({ x: t.float32(), z: t.float32(), yaw: t.float32(), lunge: t.boolean() }, 'SharkFin');
export type SharkFin = InstanceType<typeof SharkFin>;
export const SeaState = schema({ sharks: t.array(SharkFin) }, 'SeaState');
export type SeaState = InstanceType<typeof SeaState>;

/** Thủ Thành: a monster (server-driven). state: WALK | ATTACK | FLY | LAND | BREATH | DIE. */
export const Monster = schema(
  {
    id: t.uint16(), kind: t.string(), x: t.float32(), y: t.float32(), z: t.float32(), yaw: t.float32(),
    hp: t.float32(), maxHp: t.float32(), state: t.string(), hitAt: t.float32(),
    /** Last hit was a critical (damage numbers), elite affix ('' = normal), boss enraged. */
    crit: t.boolean(), elite: t.string(), enraged: t.boolean(),
    /** Bosses: phase 1–3 (by health). */
    phase: t.uint8(),
    /** Status shown on the model: 'F' frozen, 'S' slowed (frost), 'B' burning, '' none. */
    fx: t.string(),
  },
  'Monster',
);
export type Monster = InstanceType<typeof Monster>;
export const WeaponPickup = schema({ id: t.uint16(), weapon: t.string(), tier: t.uint8(), x: t.float32(), z: t.float32() }, 'WeaponPickup');
export type WeaponPickup = InstanceType<typeof WeaponPickup>;
export const Coin = schema({ id: t.uint16(), x: t.float32(), z: t.float32(), value: t.uint8() }, 'Coin');
export type Coin = InstanceType<typeof Coin>;
export const CastleState = schema(
  {
    /** Four gates (N, E, S, W) and the keep; the castle falls when the keep does. */
    gates: t.array('float32'),
    gateMax: t.float32(),
    keep: t.float32(),
    keepMax: t.float32(),
    /** Where this wave mainly comes from, e.g. "1,2" (side indices). */
    sides: t.string(),
    /** Big centre banner (wave start, leader, boss, cleared, last stand) until bannerUntil. */
    banner: t.string(),
    bannerUntil: t.float32(),
    lastStand: t.boolean(),
    /** Night themes (Đêm Hồn Ma, Đêm Titan…): the sky colour this wave (0 = day). */
    night: t.uint32(),
    /** Địa hình per side ("MAZE,,PARKOUR,DRAWBRIDGE") and raised drawbridges ("0010"). */
    terrain: t.string(),
    bridges: t.string(),
    /** Current wave (1-based; 0 = before the first) and total waves. */
    wave: t.uint8(),
    waves: t.uint8(),
    /** Game time the break before the next wave ends (0 while a wave is on). */
    breakUntil: t.float32(),
    /** Gọi sớm: ids of the players who want the next wave now (comma-separated), and how many are needed. */
    callers: t.string().default(''),
    callNeed: t.uint8(),
    /** Đồ boss: the draft in progress (see parseDraft), and each player's cống hiến share ("p1:42,p2:31"). */
    loot: t.string().default(''),
    lootShare: t.string().default(''),
    /** Sàn sụp tiles (PIT_SOLID / PIT_CRACKING / PIT_GONE) and the moat sharks. */
    tiles: t.array('uint8'),
    sharks: t.array(SharkFin),
    monsters: t.array(Monster),
    pickups: t.array(WeaponPickup),
    coins: t.array(Coin),
  },
  'CastleState',
);
export type CastleState = InstanceType<typeof CastleState>;

export const MatchState = schema(
  {
    phase: t.string(),
    roomCode: t.string(),
    hostId: t.string(),
    /** Desired NPC count and per-NPC difficulty, set by the host in the lobby. */
    npcCount: t.uint8(),
    npcDifficulties: t.array('string'),
    totalRounds: t.uint8(),
    roundIndex: t.uint8(),
    currentGame: t.string(),
    /** Seconds left in the current phase (intro / countdown / playing / result). */
    timer: t.float32(),
    /** Seconds since the current round started playing (drives moving hazards). */
    gameTime: t.float32(),
    winnerId: t.string(),
    results: t.array(RoundResultEntry),
    players: t.map(PlayerState),
    elementsEnabled: t.boolean().default(true),
    /** When true nobody is eliminated: all rounds are played and the most points wins. */
    noElimination: t.boolean().default(false),
    /** Skill card draft between rounds. */
    cardsEnabled: t.boolean().default(true),
    /** Host's picks: minigames / elements taken out of the random pool (empty = everything on). */
    disabledGames: t.array('string'),
    disabledElements: t.array('string'),
    /** Thủ Thành: number of waves (host setting). */
    castleWaves: t.uint8().default(10),
    /** Sân thử Thủ Thành (host setting): a castle-only test ground with every item at hand. */
    castleSandbox: t.boolean().default(false),
    effects: t.array(ElementEffect),
    rlgl: t.ref(RlglState).optional(),
    bridge: t.ref(BridgeState).optional(),
    collapse: t.ref(CollapseState).optional(),
    maze: t.ref(MazeState).optional(),
    doors: t.ref(DoorsState).optional(),
    paint: t.ref(PaintState).optional(),
    sea: t.ref(SeaState).optional(),
    castle: t.ref(CastleState).optional(),
  },
  'MatchState',
);
export type MatchState = InstanceType<typeof MatchState>;
