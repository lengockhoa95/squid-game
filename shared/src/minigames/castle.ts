export * from './castleMap.ts';
export * from './castleClasses.ts';

/**
 * Thủ Thành: defend the castle gate against waves of monsters (slimes, skeletons, bats); every
 * 5th wave is a dragon boss. Right click attacks; monsters drop weapons of 4 rarities; after each
 * wave everyone picks a weapon skill card (max level unlocks an ultimate).
 */
export const CASTLE = {
  /** Each of the four gates; when one breaks, monsters pour in and attack the keep. */
  gateHp: 150,
  keepHp: 400,
  /** Seconds before the first wave. */
  prepSeconds: 10,
  /** Gold everyone starts with (buy a first weapon before wave 1). */
  startGold: 25,
  dropChance: 0.3,
  pickupRadius: 1.2,
  pickupSeconds: 20,
  /** Break between waves (weapon card pick); ends early once everyone picked. */
  breakSeconds: 9,
  /** Gates/keep repaired by this fraction of their max between waves (broken gates come back too). */
  gateRepair: 0.25,
} as const;

export type WeaponId =
  | 'FIST' | 'SWORD' | 'SPEAR' | 'BOW' | 'GUN' | 'HAMMER' | 'DAGGERS' | 'CROSSBOW' | 'SHOTGUN' | 'STAFF'
  | 'AXE' | 'MINIGUN' | 'FLAMER' | 'FROSTER' | 'LASER';

/**
 * Special behaviour: SMASH = ground slam (area, knock-up, breaks shields), ARMOR = sniper round
 * (ignores shields/armour, pierces two), SPREAD = shotgun pellets in a cone, ORB = hand-cannon
 * shell that explodes where it lands. Models: Kenney Survival / Mini Dungeon / Blaster kits (CC0).
 */
export type WeaponSpecial = 'SMASH' | 'ARMOR' | 'SPREAD' | 'ORB' | 'SPRAY' | 'FLAME' | 'FROST' | 'BEAM';

export interface WeaponInfo {
  id: WeaponId;
  name: string;
  /** Kenney model file (none for fists). */
  model: string;
  damage: number;
  /** Reach (melee) or range (ranged), metres. */
  range: number;
  /** Half-angle of the hit arc (rad); ranged weapons hit the first monster along the line. */
  arc: number;
  ranged: boolean;
  cooldown: number;
  special?: WeaponSpecial;
}

export const WEAPONS: Readonly<Record<WeaponId, WeaponInfo>> = {
  FIST: { id: 'FIST', name: 'Tay không', model: '', damage: 1, range: 2.2, arc: 1, ranged: false, cooldown: 0.4 },
  SWORD: { id: 'SWORD', name: 'Kiếm', model: 'weapon-sword', damage: 3, range: 3.4, arc: 1.4, ranged: false, cooldown: 0.45 },
  SPEAR: { id: 'SPEAR', name: 'Giáo', model: 'weapon-spear', damage: 3.5, range: 5, arc: 0.55, ranged: false, cooldown: 0.55 },
  BOW: { id: 'BOW', name: 'Cung', model: 'weapon-bow', damage: 4, range: 26, arc: 0, ranged: true, cooldown: 0.9 },
  GUN: { id: 'GUN', name: 'Súng', model: 'weapon-shooter', damage: 1.6, range: 24, arc: 0, ranged: true, cooldown: 0.22 },
  HAMMER: { id: 'HAMMER', name: 'Búa Tạ', model: '../weapons/survival/tool-hammer-upgraded', damage: 6, range: 2.8, arc: 1.6, ranged: false, cooldown: 1, special: 'SMASH' },
  DAGGERS: { id: 'DAGGERS', name: 'Đoản Kiếm', model: '../weapons/dungeon/weapon-sword', damage: 1.3, range: 2.2, arc: 1.1, ranged: false, cooldown: 0.18 },
  CROSSBOW: { id: 'CROSSBOW', name: 'Súng Tỉa', model: '../weapons/blaster/blaster-e', damage: 8, range: 30, arc: 0, ranged: true, cooldown: 1.25, special: 'ARMOR' },
  SHOTGUN: { id: 'SHOTGUN', name: 'Súng Săn', model: '../weapons/blaster/blaster-l', damage: 1.5, range: 10, arc: 0.32, ranged: true, cooldown: 0.8, special: 'SPREAD' },
  STAFF: { id: 'STAFF', name: 'Pháo Tay', model: '../weapons/blaster/blaster-o', damage: 4, range: 20, arc: 0, ranged: true, cooldown: 0.75, special: 'ORB' },
  AXE: { id: 'AXE', name: 'Rìu Chiến', model: '../weapons/survival/tool-axe-upgraded', damage: 4.5, range: 3, arc: 2.3, ranged: false, cooldown: 0.7 },
  MINIGUN: { id: 'MINIGUN', name: 'Súng Máy', model: '../weapons/blaster/blaster-a', damage: 0.8, range: 22, arc: 0.06, ranged: true, cooldown: 0.08, special: 'SPRAY' },
  FLAMER: { id: 'FLAMER', name: 'Súng Phun Lửa', model: '../weapons/blaster/blaster-r', damage: 0.6, range: 7, arc: 0.45, ranged: true, cooldown: 0.12, special: 'FLAME' },
  FROSTER: { id: 'FROSTER', name: 'Súng Băng', model: '../weapons/blaster/blaster-g', damage: 2, range: 20, arc: 0, ranged: true, cooldown: 0.35, special: 'FROST' },
  LASER: { id: 'LASER', name: 'Súng Laser', model: '../weapons/blaster/blaster-f', damage: 3, range: 30, arc: 0, ranged: true, cooldown: 0.55, special: 'BEAM' },
};

/** Shop prices (gold) by weapon; × rarity factor. */
export const WEAPON_PRICE: Readonly<Record<WeaponId, number>> = {
  FIST: 0, SWORD: 15, DAGGERS: 15, SPEAR: 20, BOW: 22, GUN: 25, AXE: 25, HAMMER: 30, SHOTGUN: 30,
  MINIGUN: 35, FLAMER: 35, FROSTER: 35, CROSSBOW: 40, STAFF: 40, LASER: 45,
};
export const TIER_PRICE = [1, 1.8, 3, 5] as const;
export function weaponPrice(id: WeaponId, tier: number): number {
  return Math.round(WEAPON_PRICE[id] * (TIER_PRICE[Math.max(0, Math.min(3, tier))] ?? 1));
}

/** Gold: what monsters are worth, wave bonus, magnet, shop extras. */
export const GOLD = {
  value: { SLIME: 1, SKELETON: 2, BAT: 2, ARCHER: 2, BOMBER: 2, SHIELD: 3, DRAGON: 0, MINOTAUR: 0, SLIME_KING: 0, COLOSSUS: 0 } as Record<string, number>,
  eliteMul: 3,
  leader: 15,
  boss: 20,
  waveBonus: 10,
  magnet: 3.5,
  pickup: 0.9,
  seconds: 25,
  potion: 8,
  potionHeal: 50,
  repair: 12,
  repairFrac: 0.3,
  upgrade: 25,
  sellFrac: 0.5,
} as const;

/** Extra shop items (bought any time): price + tuning. */
export const SHOP_EXTRAS = {
  /** Thẻ Kỹ Năng: an extra card pick right now. */
  CARD: { price: 60, name: 'Thẻ Kỹ Năng', desc: 'Chọn thêm 1 thẻ ngay bây giờ' },
  /** Đá Nguyên Tố: element +1 level. */
  ESTONE: { price: 50, name: 'Đá Nguyên Tố', desc: 'Nguyên tố +1 bậc' },
  /** Đổi Hàng: new weapon offers. */
  REROLL: { price: 8, name: 'Đổi Hàng', desc: 'Làm mới 4 vũ khí đang bán' },
  /** Gia Cố Cổng: every gate gets more max health (and heals by as much). */
  FORTIFY: { price: 40, name: 'Gia Cố Cổng', desc: '+25 máu tối đa cho cả 4 cổng', amount: 25 },
  /** Tháp Pháo: a ballista where you stand, shooting the nearest monster. */
  TURRET: { price: 45, name: 'Tháp Pháo', desc: 'Đặt máy bắn tên tự động tại chỗ (40 giây)', seconds: 40, range: 14, every: 0.7, damage: 3 },
  /** Khiên Phép: absorbs damage until broken. */
  SHIELD: { price: 25, name: 'Khiên Phép', desc: 'Khiên chặn 40 sát thương', amount: 40 },
  /** Bình Nộ: rage full (ultimate ready). */
  RAGE: { price: 30, name: 'Bình Nộ', desc: 'Nạp đầy Nộ: tung tuyệt chiêu ngay' },
  /** Cứu Thương: full heal + every downed teammate stands up. */
  MEDIC: { price: 30, name: 'Cứu Thương', desc: 'Hồi đầy máu, dựng dậy cả đội đang gục' },
} as const;
export type ShopExtra = keyof typeof SHOP_EXTRAS;
export const SHOP_EXTRA_IDS = Object.keys(SHOP_EXTRAS) as ShopExtra[];
export const BAG_SIZE = 4;

/** Thú cưỡi (bought in the shop, G to get on / off). */
export type MountId = 'HORSE' | 'WOLF' | 'DRAGON' | 'BULL' | 'EAGLE';
export const MOUNT_IDS: readonly MountId[] = ['WOLF', 'HORSE', 'BULL', 'EAGLE', 'DRAGON'];
export interface MountInfo {
  id: MountId;
  name: string;
  price: number;
  hp: number;
  speedMul: number;
  /** Flies at this height (0 = on the ground). */
  fly: number;
  /** Rider sits this high. */
  seat: number;
  /** Mount attack: horse charge (run into monsters), wolf bite, dragon fire from above. */
  damage: number;
  every: number;
  reach: number;
}
export const MOUNTS: Readonly<Record<MountId, MountInfo>> = {
  WOLF: { id: 'WOLF', name: 'Sói Bạc', price: 35, hp: 90, speedMul: 1.55, fly: 0, seat: 0.75, damage: 2.5, every: 0.8, reach: 1.8 },
  HORSE: { id: 'HORSE', name: 'Ngựa Chiến', price: 40, hp: 120, speedMul: 1.7, fly: 0, seat: 1.15, damage: 3, every: 1, reach: 1.4 },
  BULL: { id: 'BULL', name: 'Bò Tót', price: 55, hp: 200, speedMul: 1.35, fly: 0, seat: 1.5, damage: 4, every: 1.2, reach: 1.8 },
  EAGLE: { id: 'EAGLE', name: 'Đại Bàng', price: 70, hp: 100, speedMul: 1.75, fly: 11, seat: 0.3, damage: 2.5, every: 0.9, reach: 11 },
  DRAGON: { id: 'DRAGON', name: 'Rồng Con', price: 90, hp: 150, speedMul: 1.4, fly: 11, seat: 1.05, damage: 3, every: 1.4, reach: 12 },
};
export function isMountId(v: unknown): v is MountId {
  return typeof v === 'string' && v in MOUNTS;
}
/** Flying mounts: Space climbs, C dives, never fall. */
export function mountFlies(id: unknown): boolean {
  return isMountId(id) && MOUNTS[id].fly > 0;
}

/** Nâng cấp thú: levels 1–3, each one stronger and with a new look (and name). */
export const MOUNT_MAX_LEVEL = 3;
export const MOUNT_LEVEL_NAMES: Readonly<Record<MountId, readonly [string, string, string]>> = {
  WOLF: ['Sói Bạc', 'Sói Chiến', 'Sói Tuyết Thần'],
  HORSE: ['Ngựa Chiến', 'Chiến Mã Thiết Giáp', 'Thiên Mã Hoàng Kim'],
  BULL: ['Bò Tót', 'Bò Tót Thiết Giáp', 'Ngưu Ma Dung Nham'],
  EAGLE: ['Đại Bàng', 'Đại Bàng Chiến', 'Kim Bằng'],
  DRAGON: ['Rồng Con', 'Rồng Chiến', 'Rồng Lửa Xanh'],
};
export const MOUNT_LEVEL = { hp: 0.4, damage: 0.5, speed: 0.06, cooldown: 0.12, scale: 0.1 } as const;
export function mountName(id: MountId, level: number): string {
  return MOUNT_LEVEL_NAMES[id][Math.max(1, Math.min(MOUNT_MAX_LEVEL, level)) - 1]!;
}
export function mountHpMax(id: MountId, level: number): number {
  return Math.round(MOUNTS[id].hp * (1 + MOUNT_LEVEL.hp * (Math.max(1, level) - 1)));
}
export function mountDamage(id: MountId, level: number): number {
  return MOUNTS[id].damage * (1 + MOUNT_LEVEL.damage * (Math.max(1, level) - 1));
}
export function mountSpeed(id: MountId, level: number): number {
  return MOUNTS[id].speedMul + MOUNT_LEVEL.speed * (Math.max(1, level) - 1);
}
/** Chiêu thú cooldown at this level. */
export function mountCooldown(id: MountId, level: number): number {
  return MOUNT_SKILLS[id].cooldown * (1 - MOUNT_LEVEL.cooldown * (Math.max(1, level) - 1));
}
/** Price to raise `id` from `level` to level + 1. */
export function mountUpgradePrice(id: MountId, level: number): number {
  return Math.round(MOUNTS[id].price * (level <= 1 ? 0.8 : 1.3));
}
/** Up to this many mounts owned at once (sell one to buy another). */
export const MOUNT_SLOTS = 3;
/** Selling a mount gives back this share of what it cost (price + upgrades). */
export const MOUNT_SELL_FRAC = 0.5;
export function mountValue(id: MountId, level: number): number {
  let v = MOUNTS[id].price;
  for (let l = 1; l < level; l++) v += mountUpgradePrice(id, l);
  return v;
}
/** Owned mounts in order ("WOLF:2,HORSE:1" → ['WOLF', 'HORSE']). */
export function ownedMounts(s: string): MountId[] {
  return Object.keys(parseMountLevels(s)) as MountId[];
}
export function mountLevelOf(s: string, id: string): number {
  return isMountId(id) ? parseMountLevels(s)[id] ?? 0 : 0;
}
export function formatMounts(levels: Partial<Record<MountId, number>>): string {
  return Object.entries(levels).map(([k, v]) => `${k}:${v}`).join(',');
}
/** "WOLF:2,HORSE:1" → levels (a bare "WOLF" is level 1). */
export function parseMountLevels(s: string): Partial<Record<MountId, number>> {
  const out: Partial<Record<MountId, number>> = {};
  for (const part of s.split(',')) {
    const [id, lv] = part.split(':');
    if (isMountId(id)) out[id] = Math.max(1, Math.min(MOUNT_MAX_LEVEL, Number(lv) || 1));
  }
  return out;
}

/**
 * Chiêu thú: each mount has a skill on its own cooldown, cast by itself when it is worth it
 * (`minTargets` monsters in `range`, or any boss).
 */
export interface MountSkillInfo { name: string; desc: string; cooldown: number; range: number; minTargets: number }
export const MOUNT_SKILLS: Readonly<Record<MountId, MountSkillInfo>> = {
  WOLF: { name: 'Tru Trăng', desc: 'Quái trong 7m hoảng sợ chạy ngược 2 giây, gọi 2 sói ma đánh cùng 5 giây (cấp 3: 3 sói ma)', cooldown: 6, range: 7, minTargets: 2 },
  HORSE: { name: 'Xung Phong', desc: 'Lao thẳng 8m, húc văng quái trên đường (cấp 3: húc liền 2 lần)', cooldown: 5, range: 8, minTargets: 2 },
  BULL: { name: 'Địa Chấn Sừng', desc: 'Dậm đất: quái trong 5m mất máu, choáng 1,5 giây (cấp 3: thêm dư chấn 8m)', cooldown: 7, range: 5, minTargets: 3 },
  EAGLE: { name: 'Bão Lông Vũ', desc: 'Phóng 8 lông vũ sắc vào quái trong 14m, trúng cả quái bay (cấp 3: 14 lông)', cooldown: 6, range: 14, minTargets: 2 },
  DRAGON: { name: 'Hỏa Tức', desc: 'Phun lửa hình nón 10m về phía quái đông nhất, đốt cháy 3 giây (cấp 3: lửa xanh mạnh hơn)', cooldown: 7, range: 10, minTargets: 2 },
};
/** Tuning for the mount skills (scaled by level: × (1 + power·(level − 1))). */
export const MOUNT_SKILL_FX = {
  power: 0.4,
  wolfFear: 2, wolfSpirits: 5, wolfSpiritBite: 3, wolfSpiritEvery: 0.6,
  horseDash: 8, horseWidth: 1.6, horseDamage: 6, horseKnock: 4,
  bullRadius: 5, bullDamage: 7, bullStun: 1.5, bullAfterRadius: 8,
  eagleFeathers: 8, eagleFeathersMax: 14, eagleDamage: 3,
  dragonArc: 0.6, dragonDamage: 6, dragonBurn: 3,
} as const;

/** D0–D3: drop that bag slot for the pending weapon (bag full); DX: keep the bag, leave the new weapon. */
export type ShopItem = 'W0' | 'W1' | 'W2' | 'W3' | 'POTION' | 'REPAIR' | 'UPGRADE' | 'SELL' | 'M_WOLF' | 'M_HORSE' | 'M_BULL' | 'M_EAGLE' | 'M_DRAGON' | 'U_WOLF' | 'U_HORSE' | 'U_BULL' | 'U_EAGLE' | 'U_DRAGON' | 'R_WOLF' | 'R_HORSE' | 'R_BULL' | 'R_EAGLE' | 'R_DRAGON' | 'X_WOLF' | 'X_HORSE' | 'X_BULL' | 'X_EAGLE' | 'X_DRAGON' | 'D0' | 'D1' | 'D2' | 'D3' | 'DX'
  | 'CARD' | 'ESTONE' | 'REROLL' | 'FORTIFY' | 'TURRET' | 'SHIELD' | 'RAGE' | 'MEDIC';
export const SHOP_ITEMS: readonly ShopItem[] = [
  'W0', 'W1', 'W2', 'W3', 'POTION', 'REPAIR', 'UPGRADE', 'SELL', 'M_WOLF', 'M_HORSE', 'M_BULL', 'M_EAGLE', 'M_DRAGON', 'U_WOLF', 'U_HORSE', 'U_BULL', 'U_EAGLE', 'U_DRAGON', 'R_WOLF', 'R_HORSE', 'R_BULL', 'R_EAGLE', 'R_DRAGON', 'X_WOLF', 'X_HORSE', 'X_BULL', 'X_EAGLE', 'X_DRAGON', 'D0', 'D1', 'D2', 'D3', 'DX',
  'CARD', 'ESTONE', 'REROLL', 'FORTIFY', 'TURRET', 'SHIELD', 'RAGE', 'MEDIC',
];
/** "SWORD:2:S1" → the pending weapon and where it comes from (S = shop slot, P = pickup id). */
export function parsePending(s: string): { weapon: WeaponId; tier: number; from: 'S' | 'P'; ref: number } | null {
  const [w, t, src] = s.split(':');
  if (!isWeaponId(w) || !src || (src[0] !== 'S' && src[0] !== 'P')) return null;
  return { weapon: w, tier: Number(t) || 0, from: src[0], ref: Number(src.slice(1)) || 0 };
}
export function isShopItem(v: unknown): v is ShopItem {
  return typeof v === 'string' && (SHOP_ITEMS as readonly string[]).includes(v);
}
/** "SWORD:1,GUN:0,-,LASER:2" → offers ('-' = sold). */
export function parseShop(s: string): Array<{ weapon: WeaponId; tier: number } | null> {
  return s.split(',').filter((x) => x !== '').map((x) => {
    const [w, t] = x.split(':');
    return isWeaponId(w) ? { weapon: w, tier: Number(t) || 0 } : null;
  });
}

/** Weapon specials tuning. */
export const WEAPON_FX = { smashRadius: 2.4, smashStun: 0.5, pellets: 6, orbRadius: 2.6, boltPierce: 2, flameBurn: 1.5 } as const;

export const DROP_WEAPONS: readonly WeaponId[] = ['SWORD', 'SPEAR', 'BOW', 'GUN', 'HAMMER', 'DAGGERS', 'CROSSBOW', 'SHOTGUN', 'STAFF', 'AXE', 'MINIGUN', 'FLAMER', 'FROSTER', 'LASER'];

export function isWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && v in WEAPONS;
}

export type MonsterKind = 'SLIME' | 'SKELETON' | 'BAT' | 'ARCHER' | 'SHIELD' | 'BOMBER' | 'DRAGON' | 'MINOTAUR' | 'SLIME_KING' | 'COLOSSUS';

export interface MonsterInfo {
  kind: MonsterKind;
  hp: number;
  speed: number;
  /** Damage per second to the gate while touching it. */
  gateDps: number;
  /** Flight height (0 = walks). */
  fly: number;
  points: number;
  radius: number;
  /** Bats chase players instead of the gate. */
  huntsPlayers: boolean;
}

export const MONSTERS: Readonly<Record<MonsterKind, MonsterInfo>> = {
  SLIME: { kind: 'SLIME', hp: 3, speed: 2.1, gateDps: 2, fly: 0, points: 1, radius: 0.6, huntsPlayers: false },
  SKELETON: { kind: 'SKELETON', hp: 6, speed: 2.9, gateDps: 3, fly: 0, points: 2, radius: 0.5, huntsPlayers: false },
  BAT: { kind: 'BAT', hp: 3, speed: 4, gateDps: 0, fly: 1.3, points: 2, radius: 0.5, huntsPlayers: true },
  ARCHER: { kind: 'ARCHER', hp: 4, speed: 2.6, gateDps: 1, fly: 0, points: 2, radius: 0.5, huntsPlayers: false },
  SHIELD: { kind: 'SHIELD', hp: 10, speed: 2, gateDps: 4, fly: 0, points: 3, radius: 0.7, huntsPlayers: false },
  BOMBER: { kind: 'BOMBER', hp: 2, speed: 4.4, gateDps: 0, fly: 0, points: 2, radius: 0.5, huntsPlayers: false },
  DRAGON: { kind: 'DRAGON', hp: 70, speed: 4.4, gateDps: 0, fly: 8, points: 0, radius: 3.2, huntsPlayers: true },
  MINOTAUR: { kind: 'MINOTAUR', hp: 70, speed: 3.2, gateDps: 6, fly: 0, points: 0, radius: 1.3, huntsPlayers: true },
  SLIME_KING: { kind: 'SLIME_KING', hp: 70, speed: 1.7, gateDps: 8, fly: 0, points: 0, radius: 1.8, huntsPlayers: true },
  COLOSSUS: { kind: 'COLOSSUS', hp: 70, speed: 1.6, gateDps: 6, fly: 0, points: 0, radius: 2.2, huntsPlayers: true },
};

/** Bosses (one every BOSS_EVERY waves; the last wave is always the dragon). */
export const BOSS_KINDS: readonly MonsterKind[] = ['COLOSSUS', 'MINOTAUR', 'SLIME_KING', 'DRAGON'];
/** Boss waves before the last one cycle through these; the last wave is always the dragon. */
export const MID_BOSSES: readonly MonsterKind[] = ['COLOSSUS', 'MINOTAUR', 'SLIME_KING'];
export const BOSS_NAMES: Readonly<Partial<Record<MonsterKind, string>>> = { DRAGON: 'Hỏa Long', MINOTAUR: 'Minotaur', SLIME_KING: 'Vua Slime', COLOSSUS: 'Cự Nhân' };
export const BOSS_HP_PER_PLAYER: Readonly<Partial<Record<MonsterKind, number>>> = { DRAGON: 200, MINOTAUR: 150, SLIME_KING: 130, COLOSSUS: 160 };

export function isBoss(kind: string): boolean {
  return (BOSS_KINDS as readonly string[]).includes(kind);
}

/** Which boss comes on a boss wave: Cự Nhân → Minotaur → Vua Slime → …, and always the dragon last. */
export function bossFor(wave: number, waves: number): MonsterKind {
  if (wave >= waves) return 'DRAGON';
  return MID_BOSSES[(Math.floor(wave / BOSS_EVERY) - 1) % MID_BOSSES.length]!;
}

/**
 * Cự Nhân: a stone giant taller than the walls. It slams players (even up on the walls) after a
 * telegraph, stomps around its feet and pounds the gate. Its weak spot is the glowing crystal on the
 * nape: hits there deal napeMul damage (climb a tower or hook onto its back with T).
 */
export const COLOSSUS = {
  height: 9,
  /** Nape point (just under the back of its big head): this high up (× height), this far behind the axis (× radius). */
  napeUp: 0.5,
  napeBack: 0.95,
  napeMul: 5,
  /** Melee / chest distance (m) to the nape that counts as hitting it; ray tolerance for shots. */
  napeReach: 3.2,
  napeRay: 1.1,
  slamEvery: 4,
  slamWind: 1,
  slamReach: 13,
  slamRadius: 3.2,
  slamDamage: 28,
  slamKnock: 12,
  stompEvery: 4,
  stompRadius: 5,
  stompDamage: 15,
  /** Hook onto its back and cling there this long. */
  clingSeconds: 3,
  /** Falls forward when it dies, crushing monsters in front. */
  fallLength: 9,
  fallDamage: 60,
} as const;

/** Cung thủ xương: keeps its distance and shoots — players on the walls first. */
export const ARCHER_AI = { range: 14, minRange: 7, cooldown: 2.2, damage: 10, arrowSpeed: 26 } as const;
/** Hiệp sĩ khiên: hits from the front barely hurt (go around!). */
export const SHIELD_AI = { frontArc: 1.0, frontMul: 0.2 } as const;
/** Yêu tinh ôm bom: rushes a gate and blows up (killing it early blows up its friends instead). */
export const BOMBER_AI = { gateDamage: 18, radius: 3.5, playerDamage: 25, monsterDamage: 6, fuse: 0.6 } as const;

/** Quái tinh anh: bigger and tougher with an affix; more frequent in later waves. */
export type EliteAffix = 'FAST' | 'ARMOR' | 'EXPLODE' | 'GIANT';
export const ELITE_AFFIXES: readonly EliteAffix[] = ['FAST', 'ARMOR', 'EXPLODE', 'GIANT'];
export const ELITE_NAMES: Readonly<Record<EliteAffix, string>> = { FAST: 'Tốc biến', ARMOR: 'Giáp sắt', EXPLODE: 'Nổ tung', GIANT: 'Khổng lồ' };
export const ELITE = { hpMul: 2.5, pointsMul: 3, fastMul: 1.6, armorMul: 0.55, giantHpMul: 2, explodeRadius: 3, explodeDamage: 20 } as const;
export function eliteChance(wave: number): number {
  return Math.min(0.25, 0.03 + wave * 0.012);
}
/** Bosses enrage at half health: faster, shorter cooldowns, and call minions once. */
export const ENRAGE = { at: 0.5, speedMul: 1.4, cooldownMul: 0.6, minions: 4 } as const;

/** Móc câu: aim at a ledge (wall walkway, tower, keep) and get reeled up. */
export const HOOK = { range: 20, cooldown: 4, maxSeconds: 1.2 } as const;

/** Minotaur: chase, wind up, then charge in a straight line. */
export const MINOTAUR = { chaseSeconds: 3, windSeconds: 0.9, chargeSeconds: 1.1, chargeSpeed: 13, damage: 35, knock: 14, gateDamage: 10 } as const;
/** Vua Slime: hops onto players and slams; splits into small slimes (at 2/3, 1/3 hp and on death). */
export const SLIME_KING = { hopEvery: 4.5, hopSeconds: 0.8, hopHeight: 3, slamRadius: 4, damage: 25, knock: 10, splitCount: 3, deathSplit: 5 } as const;

/** Host setting: how many waves (a boss every BOSS_EVERY waves, the last wave is always a boss). */
export const CASTLE_WAVE_OPTIONS = [5, 10, 15, 20] as const;
export const CASTLE_DEFAULT_WAVES = 10;
export const BOSS_EVERY = 5;

export function castleWaveCount(v: number): number {
  return (CASTLE_WAVE_OPTIONS as readonly number[]).includes(v) ? v : CASTLE_DEFAULT_WAVES;
}

export function isBossWave(wave: number): boolean {
  return wave > 0 && wave % BOSS_EVERY === 0;
}

/** Round time limit for a castle with this many waves (generous: waves end when cleared). */
export function castleTimeLimit(waves: number): number {
  return waves * 70 + 60;
}

export interface WaveSpawn {
  kind: MonsterKind;
  count: number;
  /** HP multiplier (later stages are tougher). */
  hpMul: number;
}

/** Monsters of wave `wave` (1-based) for `players` players. Every 5th wave is the dragon. */
export function castleWave(wave: number, players: number, waves = 99): WaveSpawn[] {
  const stage = Math.floor((wave - 1) / BOSS_EVERY); // 0 for waves 1–5, 1 for 6–10…
  const hpMul = 1 + (wave - 1) * 0.25 + stage * 0.4;
  const n = Math.max(1, players);
  const count = (perPlayer: number) => Math.max(4, Math.round(perPlayer * 1.25 * n * (1 + (wave - 1) * 0.08 + stage * 0.2)));
  if (isBossWave(wave)) {
    const out: WaveSpawn[] = [{ kind: bossFor(wave, waves), count: 1, hpMul: 1 + stage * 0.7 }];
    if (stage > 0) out.push({ kind: 'BAT', count: count(0.5 + stage * 0.25), hpMul });
    return out;
  }
  switch (wave % BOSS_EVERY) {
    case 1:
      return [{ kind: 'SLIME', count: count(2.6), hpMul }, ...(stage > 0 ? [{ kind: 'BOMBER' as const, count: count(0.4), hpMul }] : [])];
    case 2:
      return [{ kind: 'SLIME', count: count(1.5), hpMul }, { kind: 'SKELETON', count: count(1.4), hpMul }, { kind: 'ARCHER', count: count(0.6), hpMul }];
    case 3:
      return [{ kind: 'SKELETON', count: count(1.4), hpMul }, { kind: 'SHIELD', count: count(0.7), hpMul }, { kind: 'BAT', count: count(1.2), hpMul }, { kind: 'BOMBER', count: count(0.4), hpMul }];
    default:
      return [
        { kind: 'SLIME', count: count(1.2), hpMul }, { kind: 'SKELETON', count: count(1.4), hpMul }, { kind: 'SHIELD', count: count(0.6), hpMul },
        { kind: 'ARCHER', count: count(0.8), hpMul }, { kind: 'BAT', count: count(1.2), hpMul }, { kind: 'BOMBER', count: count(0.6), hpMul },
      ];
  }
}

// --- Weapon rarity -----------------------------------------------------------------------------

export interface RarityInfo {
  name: string;
  color: string;
  /** Damage multiplier. */
  mul: number;
  /** Cooldown multiplier. */
  speed: number;
}

/** 0 Thường · 1 Hiếm · 2 Huyền thoại · 3 Truyền thuyết (unlocks the weapon's ultimate). */
export const RARITIES: readonly RarityInfo[] = [
  { name: 'Thường', color: '#d9d9e3', mul: 1, speed: 1 },
  { name: 'Hiếm', color: '#3aa0ff', mul: 1.3, speed: 1 },
  { name: 'Huyền thoại', color: '#c77dff', mul: 1.65, speed: 0.95 },
  { name: 'Truyền thuyết', color: '#ffb020', mul: 2.1, speed: 0.9 },
];
export const MAX_TIER = RARITIES.length - 1;

/** Drop rarity: better odds in later waves. `r` is a uniform random number in [0, 1). */
export function rollRarity(wave: number, r: number): number {
  const w = [Math.max(20, 65 - wave * 2.5), 25, 6 + wave, 0.5 + wave * 0.35];
  const total = w.reduce((a, b) => a + b, 0);
  let x = r * total;
  for (let i = 0; i < w.length; i++) {
    x -= w[i]!;
    if (x < 0) return i;
  }
  return MAX_TIER;
}

// --- Weapon skill cards (after each wave) -----------------------------------------------------

export type PerkId =
  | 'POWER' | 'HASTE' | 'REACH' | 'CRIT' | 'TORNADO' | 'BOUNCE' | 'PIERCE'
  | 'VAMP' | 'FROST' | 'BURN' | 'STORM' | 'BLAST' | 'FORGE' | 'ELEM';
export const PERK_IDS: readonly PerkId[] = ['POWER', 'HASTE', 'REACH', 'CRIT', 'TORNADO', 'BOUNCE', 'PIERCE', 'VAMP', 'FROST', 'BURN', 'STORM', 'BLAST', 'FORGE', 'ELEM'];

/** Nguyên tố: 5 levels per element (the "Nâng Nguyên Tố" card); level 5 is the awakening. */
export const ELEMENT_MAX_LEVEL = 5;
export const ELEMENT_TIERS: Readonly<Record<string, readonly string[]>> = {
  THUNDER: ['Sét đánh quái quanh con trỏ, choáng', 'Sét lan thêm 3 con', 'Để lại vùng điện 4s', '3 tia sét liên tiếp', 'THIÊN LÔI GIÁNG THẾ: mưa sét 4s'],
  EARTH: ['Cột đá đâm quái, chặn đường', 'Dựng tường 3 cột', 'Đá vụn văng ra', 'Cột đá tự bắn đá 4s', 'ĐỊA LONG THỨC TỈNH: vòng đá hất tung 7m'],
  WATER: ['Vũng lầy làm quái chậm', 'Vũng to hơn, chậm hơn', 'Đồng đội trong vũng hồi máu', 'Vũng băng đóng băng quái', 'HỒNG THUỶ: sóng thần đẩy lùi 10m'],
  WIND: ['Thổi văng quái', 'Thổi rộng hơn + choáng', 'Lốc nhỏ hút quái 4s', 'Lốc bay theo hướng ngắm', 'BÃO TÁP: 3 cơn lốc quét quanh thành'],
  FIRE: ['Chạy nhanh, đòn x1.5', 'Vệt lửa trên đường chạy', 'Đòn đánh gây cháy', 'Người bốc lửa đốt quái chạm vào', 'HOẢ PHƯỢNG HOÀNG: phượng lửa lao tới thiêu rụi'],
  DARK: ['Quái lạc đường 3.5s', 'Quái lạc đánh lẫn nhau', 'Quái trong mây ăn thêm 30% sát thương', 'Mây đen tồn tại 4s', 'HẮC DẠ: tối sầm 5s, cả đội +30%'],
  SWAP: ['Đẩy 1 quái về hang', 'Đẩy 3 quái về hang', 'Đổi chỗ với 1 con quái', 'Cổng dịch chuyển 4s', 'ĐẢO NGƯỢC THỜI KHÔNG: quái trong 10m về hang'],
  CLONE: ['2 bản sao đánh quái (40%)', 'Bản sao lâu hơn (55%)', '3 bản sao', 'Bản sao dùng hiệu ứng thẻ', 'VẠN ẢNH: 5 bản sao (80%), nổ khi biến mất'],
  BLINK: ['Dịch chuyển 5m', 'Dịch chuyển 9m + sóng chấn', 'Hồi chiêu nhanh gấp đôi', 'Để lại cổng cho đồng đội', 'THUẤN SÁT: chém xuyên 5 quái'],
};
export const PERK_MAX = 3;

export interface PerkInfo {
  id: PerkId;
  name: string;
  color: string;
  desc: string;
  /** Ultimate unlocked at max level (none for FORGE). */
  ult?: { name: string; desc: string };
}

export const PERKS: Readonly<Record<PerkId, PerkInfo>> = {
  POWER: { id: 'POWER', name: 'Sức Mạnh', color: '#ff5a4f', desc: '+20% sát thương', ult: { name: 'Địa Chấn', desc: 'Dậm đất, quái quanh 6m văng & mất máu' } },
  HASTE: { id: 'HASTE', name: 'Tốc Đánh', color: '#ffd23f', desc: 'Đánh nhanh hơn 10%', ult: { name: 'Bão Đạn', desc: 'Bắn 12 tia ra mọi hướng' } },
  REACH: { id: 'REACH', name: 'Tầm Xa', color: '#3ad1ff', desc: '+25% tầm đánh; cấp 3: bắn xuyên', ult: { name: 'Mưa Tên', desc: 'Trúng mọi quái trong 15m (cả rồng bay)' } },
  CRIT: { id: 'CRIT', name: 'Chí Mạng', color: '#c77dff', desc: '+15% cơ hội x2 sát thương', ult: { name: 'Thiên Lôi', desc: 'Sét đánh 5 quái máu cao nhất' } },
  TORNADO: { id: 'TORNADO', name: 'Lốc Kiếm', color: '#7bffb0', desc: 'Đòn cận chiến thả lốc xoáy bay thẳng, cuốn quái (cấp cao: thả thường hơn)' },
  BOUNCE: { id: 'BOUNCE', name: 'Đạn Nảy', color: '#ffa94d', desc: 'Đạn/tên trúng quái nảy sang thêm 1 con mỗi cấp' },
  PIERCE: { id: 'PIERCE', name: 'Thương Xuyên Thấu', color: '#ff7bd5', desc: 'Đòn cận chiến đâm xuyên một đường dài, trúng mọi quái trên đường' },
  VAMP: { id: 'VAMP', name: 'Hút Máu', color: '#ff4f6d', desc: 'Mỗi đòn trúng hồi máu (cấp 3: hồi cả đồng đội gần)' },
  FROST: { id: 'FROST', name: 'Băng Giá', color: '#8fe3ff', desc: 'Đòn đánh làm quái chậm; trúng 3 lần thì đóng băng' },
  BURN: { id: 'BURN', name: 'Lửa Thiêu', color: '#ff8a2f', desc: 'Đòn đánh đốt cháy quái mất máu theo thời gian' },
  STORM: { id: 'STORM', name: 'Sấm Truyền', color: '#ffe14a', desc: 'Cứ vài đòn lại gọi sét đánh xuống mục tiêu' },
  BLAST: { id: 'BLAST', name: 'Bùng Nổ', color: '#ff5a2f', desc: 'Quái bạn giết nổ tung, gây sát thương lan' },
  ELEM: { id: 'ELEM', name: 'Nâng Nguyên Tố', color: '#c77dff', desc: 'Nguyên tố lên 1 bậc (tối đa 5)' },
  FORGE: { id: 'FORGE', name: 'Rèn Vũ Khí', color: '#ffb020', desc: 'Nâng vũ khí đang cầm lên 1 bậc (tối đa Huyền thoại)' },
};

export function isPerkId(v: unknown): v is PerkId {
  return typeof v === 'string' && (PERK_IDS as readonly string[]).includes(v);
}

/** "POWER:2,CRIT:1" → levels. */
export function parsePerks(s: string): Partial<Record<PerkId, number>> {
  const out: Partial<Record<PerkId, number>> = {};
  for (const part of s.split(',')) {
    const [id, lv] = part.split(':');
    if (isPerkId(id)) out[id] = Math.max(0, Math.min(PERK_MAX, Number(lv) || 0));
  }
  return out;
}

export function formatPerks(p: Partial<Record<PerkId, number>>): string {
  return PERK_IDS.filter((id) => (p[id] ?? 0) > 0).map((id) => `${id}:${p[id]}`).join(',');
}

/** Each weapon's own ultimate when it is Truyền thuyết. */
export const WEAPON_ULT: Readonly<Record<WeaponId, PerkId>> = {
  FIST: 'POWER', SWORD: 'POWER', SPEAR: 'CRIT', BOW: 'REACH', GUN: 'HASTE', HAMMER: 'POWER', DAGGERS: 'HASTE', CROSSBOW: 'CRIT', SHOTGUN: 'HASTE', STAFF: 'REACH',
  AXE: 'POWER', MINIGUN: 'HASTE', FLAMER: 'POWER', FROSTER: 'CRIT', LASER: 'REACH',
};

/** Ultimates this player can fire (all maxed perk lines, plus the weapon's own at Truyền thuyết). */
export function ultimatesFor(perks: Partial<Record<PerkId, number>>, weapon: WeaponId, tier: number): PerkId[] {
  const out = PERK_IDS.filter((id) => PERKS[id].ult && (perks[id] ?? 0) >= PERK_MAX);
  if (tier >= MAX_TIER && weapon !== 'FIST' && !out.includes(WEAPON_ULT[weapon])) out.push(WEAPON_ULT[weapon]);
  return out;
}

/** Damage dealt that fills the rage meter once (then the next attack fires the ultimate). */
export const RAGE_DAMAGE = 45;

/** Ultimate tuning (damage before rarity/power multipliers). */
/** Lốc Kiếm / Đạn Nảy / Thương Xuyên Thấu tuning. */
export const SKILL = {
  /** Lốc Kiếm: a tornado every (4 − level) melee swings. */
  tornadoSpeed: 15,
  tornadoSeconds: 0.7,
  tornadoRadius: 1.4,
  tornadoDamage: 0.9,
  bounceRange: 7,
  bounceDamage: 0.7,
  pierceWidth: 0.9,
  /** Thrust length multiplier per level and damage bonus per level. */
  pierceReach: 0.35,
  pierceDamage: 0.15,
} as const;

/** Hút Máu / Băng Giá / Lửa Thiêu / Sấm Truyền / Bùng Nổ tuning (per level). */
export const ELEMENTAL = {
  vampPerHit: 1.2,
  frostSlow: 0.25,
  frostSeconds: 2.5,
  freezeStacks: 3,
  freezeSeconds: 1.3,
  burnDpsMul: 0.5,
  burnSeconds: 3,
  stormEvery: 5,
  stormDamage: 4,
  blastRadius: 2,
  blastDamage: 2.5,
} as const;

/** Sửa cổng: stand near a damaged gate with no monsters close by to patch it up. */
export const REPAIR = { radius: 3.2, perSecond: 8, safeRadius: 5, pointsPerSecond: 0.5 } as const;

/** Combo: kills within this window keep it going; every 10 adds a points bonus. */
export const COMBO = { window: 2.8, bonusPer10: 0.1 } as const;
/** Last stand: when the keep falls below this, everyone fights harder. */
export const LAST_STAND = { at: 0.25, damageMul: 1.3 } as const;

export const ULT = {
  quakeRadius: 6,
  quakeDamage: 6,
  fanShots: 12,
  fanRange: 12,
  fanDamage: 4,
  rainRange: 15,
  rainDamage: 4,
  boltTargets: 5,
  boltDamage: 12,
} as const;

export interface WeaponStats {
  damage: number;
  cooldown: number;
  range: number;
  arc: number;
  ranged: boolean;
  crit: number;
  pierce: boolean;
  /** Multiplier for ultimates. */
  power: number;
}

export function weaponStats(weapon: WeaponId, tier: number, perks: Partial<Record<PerkId, number>>): WeaponStats {
  const w = WEAPONS[weapon];
  const r = RARITIES[Math.max(0, Math.min(MAX_TIER, tier))]!;
  const power = r.mul * (1 + 0.2 * (perks.POWER ?? 0));
  const reach = 1 + 0.25 * (perks.REACH ?? 0);
  return {
    damage: w.damage * power,
    cooldown: w.cooldown * r.speed * (1 - 0.1 * (perks.HASTE ?? 0)),
    range: w.range * reach,
    arc: w.arc,
    ranged: w.ranged,
    crit: 0.15 * (perks.CRIT ?? 0),
    pierce: (perks.REACH ?? 0) >= PERK_MAX,
    power,
  };
}

/** Dragon boss rhythm. */
export const DRAGON = {
  hpPerPlayer: 200,
  /** Circles in the air for this long, then lands. */
  flySeconds: 7,
  landSeconds: 6,
  /** Fire breath (while landed): starts this long after landing, lasts breathSeconds. */
  breathDelay: 2,
  breathSeconds: 1.5,
  breathRange: 12,
  breathArc: 0.6,
  /** While flying it rains fireballs on players (telegraphed). */
  fireballEvery: 1.5,
  fireballRadius: 3,
  fireballDamage: 22,
  /** Landing shockwave. */
  landRadius: 6,
  landDamage: 15,
  /** Points for damage dealt to the boss (per hp) and for the final blow. */
  pointsPerHp: 0.3,
  killBonus: 10,
} as const;

/** Monster contact with players: knockback speed and stun. */
export const MONSTER_HIT = { knockback: 9, stun: 0.6, cooldown: 1.4 } as const;

/** Player health in Thủ Thành: monsters hurt, at 0 you go down until a teammate revives you. */
export const PLAYER_HP = {
  max: 100,
  /** Damage by source. */
  hit: { SLIME: 10, SKELETON: 14, BAT: 8, ARCHER: 6, SHIELD: 16, BOMBER: 10, DRAGON: 22, MINOTAUR: 35, SLIME_KING: 25, COLOSSUS: 30 } as Record<MonsterKind, number>,
  breath: 35,
  shark: 20,
  fall: 25,
  /** Regeneration after `regenDelay` seconds without damage. */
  regenDelay: 5,
  regenPerSecond: 3,
  /** Healed between waves. */
  waveHeal: 30,
  /** Standing next to a downed teammate for this long revives them. */
  reviveSeconds: 2,
  reviveRadius: 1.8,
  reviveHp: 50,
  /** Downed alone this long: you get back up at the castle (and lose points). */
  autoReviveSeconds: 15,
  autoReviveHp: 40,
  downPenalty: 5,
} as const;

