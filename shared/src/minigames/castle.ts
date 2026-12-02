import { PACE, paced } from './pace.ts';
import { CASTLE_ELEMENTS } from './castleElements.ts';
export * from './castleMap.ts';
export * from './castleClasses.ts';
export * from './castleLoot.ts';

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
  prepSeconds: 12,
  /** Gold everyone starts with (buy a first weapon before wave 1). */
  startGold: 25,
  dropChance: 0.3,
  pickupRadius: 1.2,
  pickupSeconds: 20,
  /** Break between waves (weapon card pick, shopping); once everyone picked a card, at least `readySeconds` more. */
  breakSeconds: 15,
  readySeconds: 10,
  /** The next wave waits for everyone's card pick, at most this long past the break (someone gone). */
  pickWaitMax: 120,
  /** Gọi sớm: gold to everyone per second of break skipped (at most callGoldMax). */
  callGoldPerSecond: 1,
  callGoldMax: 10,
  /** Gates/keep repaired by this fraction of their max between waves (broken gates come back too). */
  gateRepair: 0.25,
} as const;

export type WeaponId =
  | 'FIST' | 'SWORD' | 'BOW' | 'GUN' | 'CROSSBOW' | 'SHOTGUN' | 'STAFF'
  | 'AXE' | 'MINIGUN' | 'FROSTER' | 'LASER' | 'GAUNTLET' | 'FLYSWORD' | 'SEAL' | 'SHURIKEN' | 'BATMON' | 'KATANA' | 'LONGSWORD'
  // Boss drops (never in the shop).
  | 'TITANFIST' | 'MACE' | 'DRAGONBOW' | 'DRAGONBLADE' | 'WEBBOW' | 'CLAW' | 'DARKSTAFF' | 'KIEPSWORD';

/**
 * Special behaviour: SMASH = ground slam (area, knock-up, breaks shields), ARMOR = sniper round
 * (ignores shields/armour, pierces two), SPREAD = shotgun pellets in a cone, ORB = hand-cannon
 * shell that explodes where it lands. Models: Kenney Survival / Mini Dungeon / Blaster kits (CC0).
 */
export type WeaponSpecial = 'SMASH' | 'ARMOR' | 'SPREAD' | 'ORB' | 'SPRAY' | 'FLAME' | 'FROST' | 'BEAM' | 'ELEMORB' | 'FLYSWORD' | 'SEAL' | 'SHURIKEN' | 'GATES' | 'KATANA' | 'GREATSWORD'
  | 'TITANFIST' | 'MACE' | 'DRAGONBOW' | 'DRAGONBLADE' | 'WEBBOW' | 'CLAW' | 'DARKSTAFF' | 'KIEPSWORD';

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
  BOW: { id: 'BOW', name: 'Cung', model: 'weapon-bow', damage: 5.5, range: 28, arc: 0, ranged: true, cooldown: 0.85 },
  GUN: { id: 'GUN', name: 'Súng', model: 'weapon-shooter', damage: 1.6, range: 24, arc: 0, ranged: true, cooldown: 0.22 },
  CROSSBOW: { id: 'CROSSBOW', name: 'Súng Tỉa', model: '../weapons/blaster/blaster-e', damage: 8, range: 30, arc: 0, ranged: true, cooldown: 1.25, special: 'ARMOR' },
  SHOTGUN: { id: 'SHOTGUN', name: 'Súng Săn', model: '../weapons/blaster/blaster-l', damage: 1.5, range: 10, arc: 0.32, ranged: true, cooldown: 0.8, special: 'SPREAD' },
  STAFF: { id: 'STAFF', name: 'Pháo Tay', model: '../weapons/blaster/blaster-o', damage: 4.8, range: 20, arc: 0, ranged: true, cooldown: 0.75, special: 'ORB' },
  AXE: { id: 'AXE', name: 'Rìu Chiến', model: '../weapons/survival/tool-axe-upgraded', damage: 4.5, range: 3, arc: 2.3, ranged: false, cooldown: 0.7 },
  MINIGUN: { id: 'MINIGUN', name: 'Súng Máy', model: '../weapons/blaster/blaster-a', damage: 0.7, range: 22, arc: 0.06, ranged: true, cooldown: 0.08, special: 'SPRAY' },
  FROSTER: { id: 'FROSTER', name: 'Súng Băng', model: '../weapons/blaster/blaster-g', damage: 2.3, range: 20, arc: 0, ranged: true, cooldown: 0.35, special: 'FROST' },
  LASER: { id: 'LASER', name: 'Súng Laser', model: '../weapons/blaster/blaster-f', damage: 3.6, range: 30, arc: 0, ranged: true, cooldown: 0.55, special: 'BEAM' },
  // Găng Nguyên Tố: orbs of your element (more, bigger, wider blasts each tier; a special per element from Truyền thuyết).
  GAUNTLET: { id: 'GAUNTLET', name: 'Vạn Tượng Thần Thủ', model: 'proc:gauntlet', damage: 3.4, range: 22, arc: 0, ranged: true, cooldown: 0.7, special: 'ELEMORB' },
  // Phi Kiếm: swords fanned behind the back fly out one by one (3 + tier of them); Kiếm Trận from Truyền thuyết.
  FLYSWORD: { id: 'FLYSWORD', name: 'Thanh Vân Phi Kiếm', model: 'proc:flysword', damage: 3.6, range: 22, arc: 0, ranged: true, cooldown: 0.3, special: 'FLYSWORD' },
  // Phiên Thiên Ấn: a stone seal grows huge and drops from the sky where you aim.
  SEAL: { id: 'SEAL', name: 'Phiên Thiên Ấn', model: 'proc:seal', damage: 15, range: 22, arc: 0, ranged: true, cooldown: 1.4, special: 'SEAL' },
  // Phi Tiêu Phân Ảnh: a star that splits into a fan mid-flight (twice from Truyền thuyết).
  SHURIKEN: { id: 'SHURIKEN', name: 'Phi Tiêu Phân Ảnh', model: 'proc:shuriken', damage: 1.6, range: 22, arc: 0, ranged: true, cooldown: 0.42, special: 'SHURIKEN' },
  // Bát Môn Độn Giáp: fists; keep punching to open the eight gates (faster, harder, then giant fist projections).
  BATMON: { id: 'BATMON', name: 'Bát Môn Độn Giáp', model: 'proc:fist', damage: 2.7, range: 2.8, arc: 1, ranged: false, cooldown: 0.27, special: 'GATES' },
  // Katana: quick cuts, each sends a blade of sword energy flying far (three from Truyền thuyết).
  KATANA: { id: 'KATANA', name: 'Nguyệt Ảnh Đao', model: 'obj:Katana', damage: 3.2, range: 3.2, arc: 1.1, ranged: false, cooldown: 0.32, special: 'KATANA' },
  // Kiếm Dài: heavy cuts, alternately sideways and overhead; a giant phantom sword repeats the cut.
  LONGSWORD: { id: 'LONGSWORD', name: 'Trảm Thiên Cự Kiếm', model: 'obj:LongSword', damage: 5.5, range: 3.8, arc: 1.5, ranged: false, cooldown: 0.7, special: 'GREATSWORD' },
  // --- Boss drops (see castleLoot.ts) ---
  // Cự Nhân: a stone fist; every punch sends a shock ring, every 4th throws a boulder.
  TITANFIST: { id: 'TITANFIST', name: 'Găng Cự Nhân', model: 'proc:stonefist', damage: 6, range: 3, arc: 1.2, ranged: false, cooldown: 0.75, special: 'TITANFIST' },
  // Minotaur: every hit stuns; every 3rd smashes the ground and throws monsters up.
  MACE: { id: 'MACE', name: 'Chùy Gai', model: 'proc:mace', damage: 7, range: 3.2, arc: 1.4, ranged: false, cooldown: 0.8, special: 'MACE' },
  // Hỏa Long: arrows burst into fire; the great sword sends a wave of fire with each cut.
  DRAGONBOW: { id: 'DRAGONBOW', name: 'Cung Hỏa Long', model: 'tint:ff5a1f:weapon-bow', damage: 5, range: 26, arc: 0, ranged: true, cooldown: 0.6, special: 'DRAGONBOW' },
  DRAGONBLADE: { id: 'DRAGONBLADE', name: 'Đại Kiếm Hỏa Long', model: 'tint:ff4a1a:obj:LongSword', damage: 6.5, range: 3.8, arc: 1.5, ranged: false, cooldown: 0.62, special: 'DRAGONBLADE' },
  // Nhện Chúa: arrows bind; every 5th throws a net over the spot.
  WEBBOW: { id: 'WEBBOW', name: 'Cung Tơ Nhện', model: 'tint:dfe6f0:weapon-bow', damage: 4, range: 26, arc: 0, ranged: true, cooldown: 0.45, special: 'WEBBOW' },
  // Lang Vương: very fast claws, every 3rd bleeds; stronger at night.
  CLAW: { id: 'CLAW', name: 'Vuốt Lang Vương', model: 'proc:claw', damage: 2.8, range: 2.6, arc: 1.2, ranged: false, cooldown: 0.26, special: 'CLAW' },
  // Hắc Ám Pháp Vương: dark bolts; what they kill gets up as a skeleton on your side.
  DARKSTAFF: { id: 'DARKSTAFF', name: 'Trượng Hắc Ám', model: 'proc:darkstaff', damage: 4.2, range: 22, arc: 0, ranged: true, cooldown: 0.7, special: 'DARKSTAFF' },
  // Thiên Kiếp's drop: a storm-violet long sword; its hits jump to a neighbour as lightning.
  KIEPSWORD: { id: 'KIEPSWORD', name: 'Thiên Kiếp Lôi Kiếm', model: 'tint:9b6bff:obj:LongSword', damage: 7.5, range: 3.8, arc: 1.5, ranged: false, cooldown: 0.6, special: 'KIEPSWORD' },
};

/** Shop prices (gold) by weapon; × rarity factor. */
export const WEAPON_PRICE: Readonly<Record<WeaponId, number>> = {
  FIST: 0, SWORD: 15, BOW: 22, GUN: 25, AXE: 25, SHOTGUN: 30,
  MINIGUN: 40, FROSTER: 35, CROSSBOW: 40, STAFF: 40, LASER: 45,
  // The special weapons all cost the same.
  GAUNTLET: 80, SHURIKEN: 80, SEAL: 80, BATMON: 80, FLYSWORD: 80, KATANA: 80, LONGSWORD: 80,
  // Boss drops: not sold in the shop; this is what selling them is worth.
  TITANFIST: 100, MACE: 100, DRAGONBOW: 100, DRAGONBLADE: 100, WEBBOW: 100, CLAW: 100, DARKSTAFF: 100, KIEPSWORD: 120,
};
/** Giáp: three levels, each more health (and from the second, less damage taken). */
export const ARMOR = [
  { name: 'Giáp Da', price: 40, hp: 25, reduce: 0, color: '#8a5a32' },
  { name: 'Giáp Sắt', price: 70, hp: 50, reduce: 0.1, color: '#a8b0c0' },
  { name: 'Giáp Vàng', price: 110, hp: 75, reduce: 0.2, color: '#ffd23f' },
] as const;
/** Khiên: blocks part of whatever hits you from the front (held in the free hand, or on the back). */
export type GuardId = 'R' | 'T' | 'C' | 'D' | 'K';
export const GUARDS: Readonly<Record<GuardId, { name: string; price: number; block: number; slow: number; model: string; desc: string }>> = {
  R: { name: 'Khiên Tròn', price: 50, block: 0.4, slow: 0, model: 'shield-round', desc: 'Chặn 40% sát thương đánh tới từ phía trước' },
  T: { name: 'Khiên Tháp', price: 90, block: 0.6, slow: 0.1, model: 'shield-rectangle', desc: 'Chặn 60% sát thương phía trước, đi chậm hơn 10%' },
  // Boss drops (not in the shop).
  C: { name: 'Khiên Cự Nhân', price: 0, block: 0.7, slow: 0, model: 'shield-rectangle', desc: 'Chặn 70% sát thương phía trước, không chậm; đỡ đòn thì phát vòng chấn động đẩy quái ra' },
  D: { name: 'Khiên Hắc Ám', price: 0, block: 0.45, slow: 0, model: 'shield-round', desc: 'Chặn 45% sát thương phía trước; cứ 30 giây tự tạo một lớp Khiên Phép' },
  K: { name: 'Kiếp Lôi Thuẫn', price: 0, block: 0.5, slow: 0, model: 'shield-round', desc: 'Chặn 50% sát thương phía trước; mỗi lần đỡ đòn phóng sét dây chuyền sang 3 quái gần' },
};
/** Front arc (half-angle, rad) a shield covers. */
export const GUARD_ARC = 1.2;
export function isGuardId(v: unknown): v is GuardId {
  return v === 'R' || v === 'T' || v === 'C' || v === 'D' || v === 'K';
}
/**
 * "42:2:R:WINGS:3" → kills, armour level (0–3), shield ('' = none), phụ kiện ('' = none), Thẻ Kỹ Năng
 * bought (the player state has no room for more fields).
 */
export function parseKit(s: string | undefined): { kills: number; armor: number; guard: GuardId | ''; acc: string; cards: number; lost: number; pinned: number } {
  const [k, a, g, acc, c, l, pin] = (s ?? '').split(':');
  return { kills: Number(k) || 0, armor: Math.max(0, Math.min(ARMOR.length, Number(a) || 0)), guard: isGuardId(g) ? g : '', acc: acc ?? '', cards: Number(c) || 0, lost: Number(l) || 0, pinned: pin === 'G' ? 1 : 0 };
}
/** Phụ kiện worn ("WINGS+EGGS" in the kit: as many as collected). */
export function kitAccs(kit: { acc: string }): string[] {
  return kit.acc ? kit.acc.split('+').filter(Boolean) : [];
}
/** Wears phụ kiện `id` (kit string or parsed kit). */
export function hasAcc(kit: string | { acc: string } | undefined, id: string): boolean {
  const k = typeof kit === 'string' || kit === undefined ? parseKit(kit) : kit;
  return kitAccs(k).includes(id);
}
export function formatKit(k: { kills: number; armor: number; guard: string; acc?: string; cards?: number; lost?: number; pinned?: number }): string {
  const tail = k.pinned ? `:${k.acc ?? ''}:${k.cards ?? 0}:${k.lost ? 1 : 0}:G` : k.lost ? `:${k.acc ?? ''}:${k.cards ?? 0}:1` : k.cards ? `:${k.acc ?? ''}:${k.cards}` : k.acc ? `:${k.acc}` : '';
  return `${k.kills}:${k.armor}:${k.guard}${tail}`;
}
/** Max health with this armour level. */
export function maxHpFor(armor: number): number {
  return 100 + (armor > 0 ? ARMOR[Math.min(ARMOR.length, armor) - 1]!.hp : 0);
}

/** The shop sells every weapon (at Thường; upgrade with Nâng), cheapest first. */
export const SHOP_WEAPONS: readonly WeaponId[] = ['SWORD', 'BOW', 'GUN', 'AXE', 'SHOTGUN', 'FROSTER', 'MINIGUN', 'CROSSBOW', 'STAFF', 'LASER', 'GAUNTLET', 'SHURIKEN', 'SEAL', 'BATMON', 'FLYSWORD', 'KATANA', 'LONGSWORD'];
/** Thần khí: the special weapons, sold already at Huyền thoại (priced for that tier). */
export const DIVINE_WEAPONS: readonly WeaponId[] = ['GAUNTLET', 'SHURIKEN', 'SEAL', 'BATMON', 'FLYSWORD', 'KATANA', 'LONGSWORD'];
export const DIVINE_TIER = 2;
export function isDivine(id: WeaponId): boolean {
  return DIVINE_WEAPONS.includes(id);
}
/** The shop's offers (Thường; Thần khí at Huyền thoại), as parseShop would return them. */
export function shopOffers(): Array<{ weapon: WeaponId; tier: number; gem: '' }> {
  return SHOP_WEAPONS.map((weapon) => ({ weapon, tier: isDivine(weapon) ? DIVINE_TIER : 0, gem: '' as const }));
}
export const TIER_PRICE = [1, 1.8, 3, 5, 8, 12] as const;
export function weaponPrice(id: WeaponId, tier: number): number {
  return Math.round(WEAPON_PRICE[id] * (TIER_PRICE[Math.max(0, Math.min(TIER_PRICE.length - 1, tier))] ?? 1));
}

/** Gold: what monsters are worth, wave bonus, magnet, shop extras. */
export const GOLD = {
  value: { SLIME: 1, SKELETON: 2, BAT: 2, ARCHER: 2, BOMBER: 2, SHIELD: 3, DRAGON: 0, MINOTAUR: 0, SLIME_KING: 0, COLOSSUS: 0, WASP: 1, SKULL: 2, GHOST: 3, SPIDER: 3, SPIDERLING: 1, THROWER: 6, SHAMAN: 4, MOLE: 3, YETI: 8, TITAN_S: 5, TITAN_L: 10, WOLF: 2, WOLF_ALPHA: 8, THIEN_DE: 0, THIEN_KIEP: 0, MIMIC: 3, MIMIC_SHOT: 3, MIMIC_L: 9, SPIDER_QUEEN: 0, WOLF_KING: 0, DARK_LORD: 0 } as Record<string, number>,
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
  ESTONE: { price: 50, name: 'Đá Nguyên Tố', desc: 'Nguyên tố của bạn lên 1 bậc (tối đa 5): mở hiệu ứng mới, bậc 3 mở lớp nhân vật, bậc 5 là chiêu thức tỉnh' },
  /** Đá Chuyển Hóa: pick the element again (once, in a break); another element costs a level. */
  ESWAP: { price: 80, name: 'Đá Chuyển Hóa', desc: 'Chọn lại nguyên tố 1 lần, ngay lúc mua; đổi sang nguyên tố khác thì mất 1 bậc' },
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
export type MountId = 'HORSE' | 'WOLF' | 'DRAGON' | 'BULL' | 'EAGLE' | 'SWORD';
export const MOUNT_IDS: readonly MountId[] = ['WOLF', 'HORSE', 'BULL', 'EAGLE', 'DRAGON', 'SWORD'];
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
  WOLF: { id: 'WOLF', name: 'Sói Bạc', price: 35, hp: 90, speedMul: 1.95, fly: 0, seat: 0.75, damage: 2.5, every: 0.8, reach: 1.8 },
  HORSE: { id: 'HORSE', name: 'Ngựa Chiến', price: 40, hp: 120, speedMul: 2.1, fly: 0, seat: 1.15, damage: 3, every: 1, reach: 1.4 },
  BULL: { id: 'BULL', name: 'Bò Tót', price: 55, hp: 200, speedMul: 1.7, fly: 0, seat: 1.5, damage: 4, every: 1.2, reach: 1.8 },
  EAGLE: { id: 'EAGLE', name: 'Đại Bàng', price: 70, hp: 100, speedMul: 2.15, fly: 11, seat: 0.3, damage: 2.5, every: 0.9, reach: 11 },
  // Phi Kiếm: stand on a giant flying katana (ngự kiếm phi hành).
  SWORD: { id: 'SWORD', name: 'Phi Kiếm', price: 80, hp: 100, speedMul: 2.2, fly: 9, seat: 0.22, damage: 3, every: 0.9, reach: 11 },
  DRAGON: { id: 'DRAGON', name: 'Rồng Con', price: 90, hp: 150, speedMul: 1.8, fly: 11, seat: 1.05, damage: 3, every: 1.4, reach: 12 },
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
  SWORD: ['Phi Kiếm', 'Ngự Kiếm', 'Thiên Kiếm'],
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
  SWORD: { name: 'Kiếm Khí Trảm', desc: 'Phóng kiếm khí vào 3 quái gần nhất trong 14m, xuyên cả hàng (cấp 3: 5 luồng)', cooldown: 5, range: 14, minTargets: 2 },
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
export type ShopItem = `W${number}` | 'POTION' | 'REPAIR' | 'UPGRADE' | 'SELL' | 'SELL_REST' | 'CALL' | 'L0' | 'L1' | 'L2' | 'M_WOLF' | 'M_HORSE' | 'M_BULL' | 'M_EAGLE' | 'M_DRAGON' | 'M_SWORD' | 'U_WOLF' | 'U_HORSE' | 'U_BULL' | 'U_EAGLE' | 'U_DRAGON' | 'U_SWORD' | 'R_WOLF' | 'R_HORSE' | 'R_BULL' | 'R_EAGLE' | 'R_DRAGON' | 'R_SWORD' | 'X_WOLF' | 'X_HORSE' | 'X_BULL' | 'X_EAGLE' | 'X_DRAGON' | 'X_SWORD' | 'G_FIRE' | 'G_ICE' | 'G_VOLT' | 'G_POISON' | 'ARMOR' | 'GUARD_R' | 'GUARD_T' | 'D0' | 'D1' | 'D2' | 'D3' | 'DX' | 'DS'
  | 'CARD' | 'ESTONE' | 'ESWAP' | 'FORTIFY' | 'TURRET' | 'SHIELD' | 'RAGE' | 'MEDIC';
export const SHOP_ITEMS: readonly ShopItem[] = [
  'POTION', 'REPAIR', 'UPGRADE', 'SELL', 'SELL_REST', 'CALL', 'L0', 'L1', 'L2', 'M_WOLF', 'M_HORSE', 'M_BULL', 'M_EAGLE', 'M_DRAGON', 'M_SWORD', 'U_WOLF', 'U_HORSE', 'U_BULL', 'U_EAGLE', 'U_DRAGON', 'U_SWORD', 'R_WOLF', 'R_HORSE', 'R_BULL', 'R_EAGLE', 'R_DRAGON', 'R_SWORD', 'X_WOLF', 'X_HORSE', 'X_BULL', 'X_EAGLE', 'X_DRAGON', 'X_SWORD', 'G_FIRE', 'G_ICE', 'G_VOLT', 'G_POISON', 'ARMOR', 'GUARD_R', 'GUARD_T', 'D0', 'D1', 'D2', 'D3', 'DX', 'DS',
  'CARD', 'ESTONE', 'ESWAP', 'FORTIFY', 'TURRET', 'SHIELD', 'RAGE', 'MEDIC',
];
/** "SWORD:2:S1" → the pending weapon and where it comes from (S = shop slot, P = pickup id). */
export function parsePending(s: string): { weapon: WeaponId; tier: number; from: 'S' | 'P'; ref: number } | null {
  const [w, t, src] = s.split(':');
  if (!isWeaponId(w) || !src || (src[0] !== 'S' && src[0] !== 'P')) return null;
  return { weapon: w, tier: Number(t) || 0, from: src[0], ref: Number(src.slice(1)) || 0 };
}
export function isShopItem(v: unknown): v is ShopItem {
  return typeof v === 'string' && ((SHOP_ITEMS as readonly string[]).includes(v) || /^W\d{1,2}$/.test(v));
}
/** "SWORD:1,GUN:0,-,LASER:2" → offers ('-' = sold). */
export function parseShop(s: string): Array<{ weapon: WeaponId; tier: number; gem: GemId | '' } | null> {
  return s.split(',').filter((x) => x !== '').map((x) => {
    const [w, t, g] = x.split(':');
    return isWeaponId(w) ? { weapon: w, tier: Number(t) || 0, gem: isGemId(g) ? g : '' } : null;
  });
}
/** One bag entry back to text ("SWORD:2" or "SWORD:2:FIRE" with a gem). */
export function formatBagEntry(b: { weapon: WeaponId; tier: number; gem?: string }): string {
  return `${b.weapon}:${b.tier}${b.gem ? `:${b.gem}` : ''}`;
}

/** Khảm Ngọc: a gem set into a weapon gives every hit of it an effect (one gem per weapon). */
export type GemId = 'FIRE' | 'ICE' | 'VOLT' | 'POISON';
export const GEM_IDS: readonly GemId[] = ['FIRE', 'ICE', 'VOLT', 'POISON'];
export const GEMS: Readonly<Record<GemId, { name: string; color: string; desc: string }>> = {
  FIRE: { name: 'Ngọc Lửa', color: '#ff7a2f', desc: 'Đòn đánh đốt cháy quái' },
  ICE: { name: 'Ngọc Băng', color: '#8fe3ff', desc: 'Đòn đánh làm chậm, trúng nhiều lần thì đóng băng' },
  VOLT: { name: 'Ngọc Sét', color: '#ffe14a', desc: 'Đòn đánh phóng tia sét sang 2 quái gần' },
  POISON: { name: 'Ngọc Độc', color: '#8aff5a', desc: 'Đòn đánh gây độc cộng dồn, quái chết vì độc lây sang con gần' },
};
export const GEM_PRICE = 40;
export const GEM_FX = { burnDps: 2, burnSeconds: 3, chill: 0.6, voltTargets: 2, voltRange: 6, voltMul: 0.5, poisonDps: 1.2, poisonMax: 5, poisonSeconds: 4, poisonSpread: 4 } as const;
export function isGemId(v: unknown): v is GemId {
  return typeof v === 'string' && (GEM_IDS as readonly string[]).includes(v);
}

/** Weapon specials tuning. */
export const WEAPON_FX = { smashRadius: 2.4, smashStun: 0.5, pellets: 6, orbRadius: 2.6, boltPierce: 2, flameBurn: 1.5 } as const;

export const DROP_WEAPONS: readonly WeaponId[] = ['SWORD', 'BOW', 'GUN', 'CROSSBOW', 'SHOTGUN', 'STAFF', 'AXE', 'MINIGUN', 'FROSTER', 'LASER', 'GAUNTLET', 'FLYSWORD', 'SEAL', 'SHURIKEN', 'BATMON', 'KATANA', 'LONGSWORD'];
/** Găng Nguyên Tố: orbs = 1 + tier; each orb's share of the damage; blast radius by tier. */
export const GAUNTLET_FX = { orbMul: 0.55, spread: 0.11, radius: 1.5, radiusPerTier: 0.3 } as const;
/**
 * Găng Nguyên Tố from Truyền thuyết: the orbs gather into one giant orb; it bursts and leaves a
 * sphere of energy there for `seconds` (longer each tier) that hurts and afflicts whatever is inside.
 */
export const GIANT_ORB = { fromTier: 3, burstMul: 2.2, radius: 3, radiusPerTier: 0.5, seconds: 2, secondsPerTier: 0.5, every: 0.35, tickMul: 0.5 } as const;
/** Vạn Tượng Thần Thủ: orbs in the ring behind the back (3 + tier, at most 8). */
export function orbRingSize(tier: number): number {
  return Math.min(8, 3 + tier);
}
/**
 * Vạn Tượng Thần Thủ (Truyền thuyết+): once every orb of the ring has been thrown (`orbRingSize` throws),
 * the orbs fly up and become one giant Thái Cực lying flat in the sky over the aim. `fall` s after that
 * (from the first throw of the orbs) it comes down like a millstone — nothing inside can leave while it
 * falls — crushes everything within `radius` m (`landMul` × the weapon's damage) and holds it floating
 * `hold` s on the ground, grinding (`grindMul` × damage every `grindEvery` s).
 */
export const TAIJI_MILL = { radius: 6, fall: 2, hold: 0.5, landMul: 6, grindMul: 1.5, grindEvery: 0.25 } as const;
export function giantOrbSeconds(tier: number): number {
  return GIANT_ORB.seconds + GIANT_ORB.secondsPerTier * Math.max(0, tier - GIANT_ORB.fromTier);
}
export function giantOrbRadius(tier: number): number {
  return GIANT_ORB.radius + GIANT_ORB.radiusPerTier * Math.max(0, tier - GIANT_ORB.fromTier);
}
/**
 * Phi Kiếm: swords in the fan (3 + tier, ≤ max); each pierces; Kiếm Trận every `rainEvery` attacks.
 * Kiếm Trận / Vạn Kiếm Quy Tông (Truyền thuyết+): every `mergeEvery`-th throw the whole fan flies up,
 * becomes one giant sword and drops on the aim `mergeFall` s later.
 */
export const FLYSWORD_FX = { base: 3, max: 8, pierce: 3, rainEvery: 6, rainSwords: 12, rainRadius: 4, rainMul: 1.2, mergeEvery: 10, mergeRadius: 3.5, mergeMul: 8, mergeFall: 2.5, rainFall: 2, mergeReach: 6 } as const;
/** Phi Kiếm: swords thrown per attack by tier (more swords leave the fan at once higher up). */
export function swordsPerThrow(tier: number): number {
  return tier >= 4 ? 3 : tier >= 2 ? 2 : 1;
}
/** Phiên Thiên Ấn: falls after `fall` s; blast radius base + per tier; stun. */
export const SEAL_FX = { fall: 2, radius: 2.6, radiusPerTier: 0.6, stun: 1.2, shock: 1.7, shockMul: 0.45 } as const;
/** Phi Tiêu Phân Ảnh: splits after `splitAt` m into 2 + tier stars (spread), again from Truyền thuyết. */
/**
 * Bát Môn Độn Giáp: every `hitsPerGate` punches in a row (fewer from Truyền thuyết) opens a gate;
 * each gate: +damage, faster punches; from `fistAt` punches throw a giant fist; the eighth gate lets
 * out one huge punch — a giant fist dropping slowly out of the sky, landing `finalFall` s later — and
 * closes them all. Gates close one by one after `decayAfter` s without a punch.
 * Tử môn (the eighth) stays while you keep punching (every `tuEvery`-th punch drops the sky fist), lets go
 * of everything after `tuHold` s of rest, and runs at `tuSpeed` — faster than any mount.
 * From Truyền thuyết the gates never close below `legendFloor` (5): they are open from the start and rest there.
 */
export const GATE_NAMES = ['Khai', 'Hưu', 'Sinh', 'Thương', 'Đỗ', 'Cảnh', 'Kinh', 'Tử'] as const;
/** Bát Môn: every punch also throws a line of light (tilted left / right in turn, so a flurry crosses). */
export const GATES_BEAM = { len: 6, perGate: 0.8, width: 0.9, mul: 0.6, tilt: 0.18 } as const;
export const GATES_FX = { max: 8, hitsPerGate: 3, hitsPerGateLegend: 2, damage: 0.15, speed: 0.05, decayAfter: 2.5, fistAt: 3, fistLen: 10, fistPerGate: 1.2, fistWidth: 1.5, fistWidthLegend: 2.4, fistLenLegend: 22, legendFloor: 5, tuEvery: 4, tuHold: 4, tuSpeed: 2.6, fistMul: 0.9, finalRadius: 5, finalMul: 8, finalFall: 2.2 } as const;
/**
 * Truyền thuyết specials of the original weapons: Kiếm Khí (sword), Mưa Tên (bow), Đạn Nảy (gun),
 * Đạn Nổ Xuyên Giáp (sniper), Đạn Lửa Chùm (shotgun), Bom Chùm (hand cannon), Lốc Rìu (axe),
 * Quá Nhiệt (minigun), Vùng Băng Giá (frost gun), Tia Tụ Năng (laser), Phong Ấn (seal).
 */
export const LEGEND = {
  swordWave: 8, swordWaveMul: 0.7,
  rainEvery: 4, rainRadius: 4, rainDelay: 2, rainMul: 1,
  bounces: 2, bounceRange: 7, bounceMul: 0.6,
  boltBlast: 3, boltBlastMul: 0.8,
  pelletBurn: 0.5, pelletKnock: 1.2,
  bomblets: 4, bombletRing: 2.5, bombletRadius: 1.8, bombletMul: 0.6,
  axeEvery: 3, axeRadius: 3.6, axeMul: 1.2,
  heatAfter: 2, heatMul: 1.3,
  iceRadius: 2.6, iceSeconds: 2.5,
  focusMax: 5, focusStep: 0.1, focusBlast: 3.5, focusBlastMul: 1.5,
  sealRingSeconds: 2, sealRingDps: 0.35,
} as const;
/** Bát Môn: each open gate makes you this much faster; while any gate is open, no status sticks. */
/** Everything a player calls down from the sky takes at least this long (s) to land. */
export const SKY_FALL = 2;
export const GATES_SPEED = 0.05;
/** Every weapon tier runs this much faster (any weapon). */
export const TIER_SPEED = 0.05;
/** From this weapon tier you run like a ninja (and Bát Môn leaves its streak). */
export const NINJA_TIER = 2;
/** Katana: sword-energy waves (1, or 3 in a fan from Truyền thuyết) that fly `range` + per tier, piercing. */
export const KATANA_FX = { range: 8, rangePerTier: 1.2, width: 1.7, mul: 0.75, fan: 0.22, knock: 1.2 } as const;
/** Katana (Truyền thuyết): every `every`-th cut, Thập Tự Trảm — two great blades of light cross in an X `at` m ahead, stay `hold` s and cut again every `tick` s (`tickMul` × a hit). */
export const CROSS_SLASH = { every: 5, at: 8, half: 8, width: 1.6, mul: 2.5, hold: 2, tick: 0.4, tickMul: 0.6 } as const;
/** Bát Môn: how far the giant fist flies with `gate` gates open (0 below `fistAt`; from Truyền thuyết always, as far as Phi Kiếm). */
export function fistReach(gate: number, tier = 0): number {
  // From Truyền thuyết the giant fist comes with every punch (even with no gate open).
  if (tier >= ULT_TIER) return GATES_FX.fistLenLegend; // flies as far as Phi Kiếm
  return gate >= GATES_FX.fistAt ? GATES_FX.fistLen + GATES_FX.fistPerGate * gate : 0;
}
/**
 * How far a weapon reaches for Tự Đánh: its range, or how far its long-range effect flies — Katana's
 * waves, the Truyền thuyết sword wave and Kiếm Dài's phantom sweep, Bát Môn's giant fist (`gate` open).
 */
export function autoReach(weapon: WeaponId, tier: number, range: number, gate = 0): number {
  let far = 0;
  if (weapon === 'KATANA') far = KATANA_FX.range + KATANA_FX.rangePerTier * tier;
  else if (weapon === 'SWORD' && tier >= ULT_TIER) far = LEGEND.swordWave;
  else if (weapon === 'LONGSWORD' && tier >= ULT_TIER) far = GREATSWORD_FX.arcRadius + GREATSWORD_FX.arcPerTier * tier;
  else if (weapon === 'BATMON') far = Math.max(fistReach(gate, tier), tier >= ULT_TIER ? 0 : GATES_BEAM.len + GATES_BEAM.perGate * gate);
  return Math.max(range, far);
}
/**
 * Kiếm Dài: cuts alternate sideways / overhead; every `every`-th cut (every cut from Truyền thuyết) a
 * giant phantom sword repeats it — a wide arc (sideways) or a long line with a stun (overhead).
 */
export const GREATSWORD_FX = { every: 3, arcRadius: 6, arcPerTier: 0.5, arcHalf: 1.2, arcMul: 1.6, lineLen: 9, linePerTier: 1, lineWidth: 1.6, lineMul: 2.2, stun: 0.5 } as const;
/**
 * Phi Tiêu Phân Ảnh — ninja kit:
 * - stars fly at `speed` m/s on a curve (the hit lands when the star gets there), split into a fan;
 * - every hit sticks the star in the monster (a mark, `markLife` s); `marks` of them blow as a
 *   Bạo Phù (`burstMul` × hit, radius `burstR`) — from Hiếm (`burstTier`);
 * - Phong Ma Thủ Lý Kiếm (Truyền thuyết): every `fumaEvery`th throw a giant star flies out
 *   `fumaRange` m and back, cutting everything within `fumaWidth` both ways (`fumaMul` × hit);
 * - Ảnh Phân Thân (Thần Thoại): every `cloneEvery`th throw two shadow ninjas join you for
 *   `cloneSeconds` s and throw with you (`cloneMul` × hit);
 * - Vạn Ảnh Phi Tiêu (Pháp Tướng, instead of Phong Ma): leap up, a ring of `rainCount` stars rains
 *   down within `rainR` m (`rainMul` × hit each monster).
 */
export const SHURIKEN_FX = {
  splitAt: 5, spread: 0.55, mul: 0.8, speed: 15,
  marks: 3, markLife: 6, burstTier: 1, burstMul: 2.4, burstR: 2.4,
  fumaEvery: 5, fumaRange: 16, fumaWidth: 1.5, fumaSpeed: 11, fumaMul: 1.5,
  cloneTier: 4, cloneEvery: 8, cloneSeconds: 6, cloneMul: 0.5, cloneSide: 1.5,
  rainCount: 12, rainR: 6, rainMul: 1.8, rainDelay: 0.45, rainFall: 2, rainLift: 9,
} as const;

/** Súng: the double jump fires a recoil shot down (the shotgun kicks hardest). */
const RECOIL_JUMP: Partial<Record<WeaponId, number>> = { SHOTGUN: 1.45, GUN: 1.2, CROSSBOW: 1.2, MINIGUN: 1.2, LASER: 1.2, FROSTER: 1.2, STAFF: 1.25 };
const SWORD_JUMP = new Set<string>(['SWORD', 'KATANA', 'LONGSWORD']);
const BATMON_JUMP = [0, 1, 2, 3, 4, 5].map((t) => ({ vy: 1.1, air: 1.3 + t * 0.15 }));
/** Bát Môn from this gate (Cảnh): jumps are huge — a super ninja. Index = gate − `SUPER_JUMP_GATE`. */
export const SUPER_JUMP_GATE = 6;
const SUPER_JUMP = [2.2, 2.6, 3];
/** Jump-height multiplier (ground and air jump) for this weapon with this many gates open (1 = normal). */
export function superJump(weapon: string | undefined, gate = 0): number {
  if (weapon !== 'BATMON' || gate < SUPER_JUMP_GATE) return 1;
  return SUPER_JUMP[Math.min(SUPER_JUMP.length - 1, gate - SUPER_JUMP_GATE)]!;
}
/** Bát Môn from this tier (Truyền thuyết): the double jump is a leap that lands with a shockwave. */
export const LEAP_TIER = 3;
/**
 * Double jump per weapon: `vy` scales its height, `air` how fast you travel until you land.
 * Guns kick higher, Bát Môn leaps farther with each weapon tier, swords spin (and go a bit
 * farther), every other weapon jumps farther.
 */
export function jumpStyle(weapon: string | undefined, tier = 0): { vy: number; air: number } {
  if (!weapon || !isWeaponId(weapon) || weapon === 'FIST') return { vy: 1, air: 1 };
  const recoil = RECOIL_JUMP[weapon];
  if (recoil) return { vy: recoil, air: 1 };
  if (SWORD_JUMP.has(weapon)) return { vy: 1, air: 1.15 };
  if (weapon === 'BATMON') return BATMON_JUMP[Math.max(0, Math.min(BATMON_JUMP.length - 1, tier))]!;
  return { vy: 1.1, air: 1.45 };
}

export function isWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && v in WEAPONS;
}

export type MonsterKind = 'SLIME' | 'SKELETON' | 'BAT' | 'ARCHER' | 'SHIELD' | 'BOMBER' | 'DRAGON' | 'MINOTAUR' | 'SLIME_KING' | 'COLOSSUS'
  | 'WASP' | 'SKULL' | 'GHOST' | 'SPIDER' | 'SPIDERLING' | 'THROWER' | 'SHAMAN' | 'MOLE' | 'YETI' | 'TITAN_S' | 'TITAN_L' | 'WOLF' | 'WOLF_ALPHA' | 'THIEN_DE' | 'THIEN_KIEP'
  | 'MIMIC' | 'MIMIC_SHOT' | 'MIMIC_L'
  | 'SPIDER_QUEEN' | 'WOLF_KING' | 'DARK_LORD';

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
  // Ong Độc: small, fast, in swarms; stings poison.
  WASP: { kind: 'WASP', hp: 1.5, speed: 5, gateDps: 0, fly: 2, points: 1, radius: 0.35, huntsPlayers: true },
  // Đầu Lâu Bom: flies over the walls and drops bombs on the gate / players on the walls.
  SKULL: { kind: 'SKULL', hp: 3, speed: 3.6, gateDps: 0, fly: 5.5, points: 2, radius: 0.5, huntsPlayers: false },
  // Hồn Ma: floats through walls; only fully hurt while it shows itself to attack.
  GHOST: { kind: 'GHOST', hp: 6, speed: 2.6, gateDps: 2, fly: 0.4, points: 3, radius: 0.5, huntsPlayers: true },
  // Nhện Độc: webs a player (pulled in, stuck); bursts into spiderlings.
  SPIDER: { kind: 'SPIDER', hp: 9, speed: 2.8, gateDps: 3, fly: 0, points: 3, radius: 0.8, huntsPlayers: false },
  SPIDERLING: { kind: 'SPIDERLING', hp: 1.5, speed: 4.2, gateDps: 1, fly: 0, points: 1, radius: 0.35, huntsPlayers: true },
  // Khổng Lồ Một Mắt: stays back and throws boulders at the gate and the walls.
  THROWER: { kind: 'THROWER', hp: 24, speed: 1.8, gateDps: 5, fly: 0, points: 6, radius: 1.1, huntsPlayers: false },
  // Pháp Sư Hắc Ám: heals and shields monsters around it — take it out first.
  SHAMAN: { kind: 'SHAMAN', hp: 7, speed: 2.2, gateDps: 1, fly: 0, points: 4, radius: 0.5, huntsPlayers: false },
  // Cua Đào Hầm: burrows under the walls and comes up inside the castle.
  MOLE: { kind: 'MOLE', hp: 6, speed: 3, gateDps: 3, fly: 0, points: 3, radius: 0.6, huntsPlayers: false },
  // Yeti Húc Thành: huge, slow, rams the gate hard; hits from the front barely hurt.
  YETI: { kind: 'YETI', hp: 40, speed: 1.5, gateDps: 9, fly: 0, points: 8, radius: 1.2, huntsPlayers: false },
  // Đêm Titan: small titans run in packs and grab players; big ones stomp and pound the gate.
  TITAN_S: { kind: 'TITAN_S', hp: 18, speed: 3.6, gateDps: 4, fly: 0, points: 5, radius: 0.9, huntsPlayers: true },
  TITAN_L: { kind: 'TITAN_L', hp: 60, speed: 1.4, gateDps: 11, fly: 0, points: 10, radius: 1.7, huntsPlayers: false },
  // Đêm Sói: wolves hunt in packs; the alpha's howl speeds them up, its death sends them running.
  WOLF: { kind: 'WOLF', hp: 4, speed: 4.6, gateDps: 2, fly: 0, points: 2, radius: 0.55, huntsPlayers: true },
  // Thiên Đế (final boss): a giant glowing god with twin swords, floating a little above the ground.
  THIEN_DE: { kind: 'THIEN_DE', hp: 70, speed: 2.4, gateDps: 10, fly: 0, points: 0, radius: 1.8, huntsPlayers: true },
  THIEN_KIEP: { kind: 'THIEN_KIEP', hp: 70, speed: 4, gateDps: 0, fly: 7, points: 0, radius: 1.1, huntsPlayers: true },
  WOLF_ALPHA: { kind: 'WOLF_ALPHA', hp: 22, speed: 4, gateDps: 4, fly: 0, points: 8, radius: 0.9, huntsPlayers: true },
  // Đêm của Kẻ Sao Chép: small golden doubles (like Thiên Đế) with a copied weapon each.
  MIMIC: { kind: 'MIMIC', hp: 9, speed: 3.3, gateDps: 3, fly: 0, points: 3, radius: 0.6, huntsPlayers: true },
  MIMIC_SHOT: { kind: 'MIMIC_SHOT', hp: 6, speed: 2.6, gateDps: 1, fly: 0, points: 3, radius: 0.6, huntsPlayers: false },
  MIMIC_L: { kind: 'MIMIC_L', hp: 45, speed: 1.9, gateDps: 9, fly: 0, points: 9, radius: 1.2, huntsPlayers: false },
  // Boss giữa trận mới: Nhện Chúa, Lang Vương, Hắc Ám Pháp Vương.
  SPIDER_QUEEN: { kind: 'SPIDER_QUEEN', hp: 70, speed: 2.6, gateDps: 7, fly: 0, points: 0, radius: 2, huntsPlayers: true },
  WOLF_KING: { kind: 'WOLF_KING', hp: 70, speed: 4.2, gateDps: 6, fly: 0, points: 0, radius: 1.6, huntsPlayers: true },
  DARK_LORD: { kind: 'DARK_LORD', hp: 70, speed: 2.2, gateDps: 4, fly: 0, points: 0, radius: 1.2, huntsPlayers: false },
};
/**
 * Kẻ Sao Chép: which weapon each one copied — picked from its id, so the server and every client
 * agree without syncing anything. Melee doubles hunt players, shooters keep their distance.
 */
export const MIMIC = {
  melee: ['SWORD', 'AXE', 'KATANA', 'LONGSWORD', 'BATMON'] as readonly WeaponId[],
  ranged: ['BOW', 'GUN', 'SHOTGUN', 'CROSSBOW', 'LASER', 'STAFF'] as readonly WeaponId[],
  /** Body heights (m): the doubles, the big one. */
  height: 2.2,
  heightL: 4.2,
} as const;
export function isMimic(kind: string): boolean {
  return kind === 'MIMIC' || kind === 'MIMIC_SHOT' || kind === 'MIMIC_L';
}
export function mimicWeapon(kind: string, id: number): WeaponId {
  const list = kind === 'MIMIC_SHOT' ? MIMIC.ranged : MIMIC.melee;
  return list[Math.abs(Math.floor(id * 2654435761) >>> 0) % list.length]!;
}
export const WOLF_PACK = paced({ howlEvery: 8, howlRange: 16, howlMul: 1.45, howlSeconds: 4, fleeRange: 20, fleeSeconds: 4, undeadHp: 0.5, undeadDelay: 1.6 } as const);
/** Titans (and Cự Nhân): a weak spot on the nape; hits there deal `mul` damage. */
export const NAPE: Readonly<Partial<Record<MonsterKind, { height: number; mul: number; reach: number; ray: number }>>> = {
  COLOSSUS: { height: 9, mul: 5, reach: 3.2, ray: 1.1 },
  TITAN_L: { height: 7.5, mul: 3, reach: 2.8, ray: 0.9 },
  TITAN_S: { height: 3.5, mul: 3, reach: 1.6, ray: 0.6 },
};
export const TITAN = paced({
  grabEvery: 5, grabReach: 1.8, liftSeconds: 0.7, throwDist: 10, throwDamage: 16,
  stompEvery: 5, stompRadius: 4.5, stompDamage: 18, stompKnock: 12,
} as const);
/** Names shown for the new special monsters (wave banners, tooltips). */
export const MONSTER_NAMES: Readonly<Partial<Record<MonsterKind, string>>> = {
  TITAN_S: 'Titan Nhỏ', TITAN_L: 'Titan Lớn', WOLF: 'Sói Hoang', WOLF_ALPHA: 'Sói Đầu Đàn', WASP: 'Ong Độc', SKULL: 'Đầu Lâu Bom', GHOST: 'Hồn Ma', SPIDER: 'Nhện Độc', SPIDERLING: 'Nhện Con', THROWER: 'Khổng Lồ Một Mắt', SHAMAN: 'Pháp Sư Hắc Ám', MOLE: 'Cua Đào Hầm', YETI: 'Yeti Húc Thành',
  MIMIC: 'Kẻ Sao Chép', MIMIC_SHOT: 'Xạ Thủ Sao Chép', MIMIC_L: 'Đại Sao Chép',
};
/** Special monster tuning. */
export const SPECIALS = paced({
  waspPoison: 2, waspPoisonTicks: 3,
  skullBombEvery: 4, skullBombFall: 0.7, skullBombRadius: 3, skullBombDamage: 14, skullGateDamage: 6,
  ghostHiddenMul: 0.3, ghostRevealRange: 4.5, ghostReveal: 3,
  webEvery: 8, webRange: 12, webPull: 0.45, webRoot: 1.3, spiderlings: 3,
  throwEvery: 4.5, throwRange: 26, throwStand: 16, throwFlight: 1.3, rockRadius: 2.6, rockDamage: 18, rockGateDamage: 10, rockKnock: 12,
  healEvery: 5, healRange: 7, healFrac: 0.12, wardFrac: 0.15, shamanStand: 9,
  burrowSeconds: 2.5,
  yetiFrontArc: 1.1, yetiFrontMul: 0.35, yetiKnock: 10,
} as const);

/** Bosses (one every BOSS_EVERY waves; the last wave is always Thiên Đế). */
export const BOSS_KINDS: readonly MonsterKind[] = ['COLOSSUS', 'MINOTAUR', 'DRAGON', 'SPIDER_QUEEN', 'WOLF_KING', 'DARK_LORD', 'THIEN_DE', 'THIEN_KIEP'];
/** Boss waves before the last one cycle through these; the last wave is always Thiên Đế. */
export const MID_BOSSES: readonly MonsterKind[] = ['COLOSSUS', 'MINOTAUR', 'DRAGON', 'SPIDER_QUEEN', 'WOLF_KING', 'DARK_LORD'];
export const BOSS_NAMES: Readonly<Partial<Record<MonsterKind, string>>> = { DRAGON: 'Hỏa Long', MINOTAUR: 'Minotaur', SLIME_KING: 'Vua Slime', COLOSSUS: 'Cự Nhân', THIEN_DE: 'Thiên Đế', THIEN_KIEP: 'Thiên Kiếp Sứ', SPIDER_QUEEN: 'Nhện Chúa', WOLF_KING: 'Lang Vương', DARK_LORD: 'Hắc Ám Pháp Vương' };
export const BOSS_HP_PER_PLAYER: Readonly<Partial<Record<MonsterKind, number>>> = { DRAGON: 180, MINOTAUR: 150, SLIME_KING: 130, COLOSSUS: 160, THIEN_DE: 260, THIEN_KIEP: 90, SPIDER_QUEEN: 150, WOLF_KING: 140, DARK_LORD: 130 };
/** Boss phases: phase 2 under 66% health, phase 3 under 33% (new attacks, faster, bigger). */
export const BOSS_PHASES = [0.66, 0.33] as const;
export const PHASE_NAMES = ['', 'Thức Tỉnh', 'Cuồng Nộ'] as const;
export function bossPhase(hp: number, maxHp: number): number {
  const f = hp / (maxHp || 1);
  return f <= BOSS_PHASES[1] ? 3 : f <= BOSS_PHASES[0] ? 2 : 1;
}
/**
 * Thiên Đế: twin-sword sweeps in front (telegraphed), sword-energy waves at far players; phase 2 adds
 * Kiếm Trận (swords rain on marked spots) and blinking to a player; phase 3 a cross slam and phantom
 * swords circling it.
 */
export const THIEN_DE = paced({
  height: 8.5, hover: 1.5,
  sweepEvery: 3.6, sweepWind: 0.8, sweepRadius: 7, sweepArc: 1.3, sweepDamage: 26, sweepKnock: 14,
  waveEvery: 5, waveLen: 18, waveWidth: 1.4, waveDamage: 18,
  rainEvery: 7, rainWind: 1.2, rainRadius: 2.6, rainDamage: 22, rainSpots: 5,
  blinkEvery: 11,
  crossEvery: 8, crossWind: 1, crossLen: 15, crossWidth: 2, crossDamage: 30,
  orbitRadius: 4, orbitDps: 10,
  /**
   * Coming in: small and untouchable for `introTiny` s, then everyone is drawn up to float round it
   * (`holdRadius` m out, `holdLift` m up) for `introHold` s while it takes every Pháp Tướng for good;
   * then it grows giant with a Hồn Pháp Tướng (one per Pháp Tướng taken, at least `soulsMin`) circling
   * it — untouchable until every soul is broken. Each soul has `soulHp` × its health.
   */
  introTiny: 3, introHold: 5, holdRadius: 7, holdLift: 4, soulsMin: 2, soulHp: 0.07, soulRadius: 6.5, soulSpin: 0.5,
} as const);
/** Hỏa Long: a hit shuts you in a volcano — stuck `seconds` s, burning `dps`; once per `every` s each. */
export const DRAGON_TRAP = { seconds: 3, dps: 7, every: 9, radius: 2.2 } as const;
/** Hỏa Long, Cự Nhân, Minotaur: their phase-2 / phase-3 extras. */
export const BOSS_FX = paced({
  dragonMeteorEvery: 1.1, dragonRingRadius: 9, dragonRingDamage: 25,
  colossusRings: [4, 7, 10] as readonly number[], colossusRingDamage: 12, colossusGateMul: 2.5,
  minotaurCharges: 3, minotaurSpin: 3, minotaurPull: 9, minotaurSpinDamage: 14,
} as const);

export function isBoss(kind: string): boolean {
  return (BOSS_KINDS as readonly string[]).includes(kind);
}

/**
 * Which boss comes on a boss wave: the mid bosses in `order` (shuffled per match; default the listed
 * order), and always Thiên Đế last.
 */
export function bossFor(wave: number, waves: number, order: readonly MonsterKind[] = MID_BOSSES): MonsterKind {
  if (wave >= waves) return 'THIEN_DE';
  return order[(Math.floor(wave / BOSS_EVERY) - 1) % order.length]!;
}

/** A fresh order of the mid bosses for one match. */
export function shuffleBosses(rng: () => number): MonsterKind[] {
  const out = [...MID_BOSSES];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Cự Nhân: a stone giant taller than the walls. It slams players (even up on the walls) after a
 * telegraph, stomps around its feet and pounds the gate. Its weak spot is the glowing crystal on the
 * nape: hits there deal napeMul damage (climb a tower or hook onto its back with T).
 */
export const COLOSSUS = paced({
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
  /** Boulder volleys at players (enraged: faster), a kick that sends players flying, wall chunks when enraged. */
  volleyEvery: 5.5,
  volleyRocks: 3,
  kickEvery: 4.5,
  kickRadius: 3.8,
  kickDamage: 15,
  kickKnock: 22,
  kickLift: 12,
  chunkEvery: 10,
  chunkRadius: 4.5,
  chunkDamage: 26,
  chunkGateDamage: 15,
} as const);

/** Cung thủ xương: keeps its distance and shoots — players on the walls first. */
export const ARCHER_AI = { range: 14, minRange: 7, cooldown: 2.2 * PACE, damage: 10, arrowSpeed: 26 } as const;
/** Hiệp sĩ khiên: hits from the front barely hurt (go around!). */
export const SHIELD_AI = { frontArc: 1.0, frontMul: 0.2 } as const;
/** Yêu tinh ôm bom: rushes a gate and blows up (killing it early blows up its friends instead). */
export const BOMBER_AI = { gateDamage: 18, radius: 3.5, playerDamage: 25, monsterDamage: 6, fuse: 0.6 } as const;

/** Quái tinh anh: bigger and tougher with an affix; more frequent in later waves. */
export type EliteAffix = 'FAST' | 'ARMOR' | 'EXPLODE' | 'GIANT' | 'REGEN' | 'THORNS' | 'CLOAK' | 'SPLIT' | 'UNDYING';
export const ELITE_AFFIXES: readonly EliteAffix[] = ['FAST', 'ARMOR', 'EXPLODE', 'GIANT', 'REGEN', 'THORNS', 'CLOAK', 'SPLIT', 'UNDYING'];
export const ELITE_NAMES: Readonly<Record<EliteAffix, string>> = {
  FAST: 'Tốc biến', ARMOR: 'Giáp sắt', EXPLODE: 'Nổ tung', GIANT: 'Khổng lồ',
  REGEN: 'Hồi máu', THORNS: 'Phản đòn', CLOAK: 'Tàng hình', SPLIT: 'Phân thân', UNDYING: 'Bất khuất',
};
/** New elite affixes: regen per second (× max hp), thorns share, cloak timing, split copies, revive health. */
export const ELITE_FX = { regen: 0.03, thorns: 0.15, thornsMax: 12, cloakEvery: 6, cloakFor: 2.2, cloakMul: 0.3, splitCount: 2, splitHp: 0.35, undyingHp: 0.4 } as const;

/** Monsters hit harder each wave (+8% per wave after the first). */
export function monsterDamageMul(wave: number): number {
  return 1 + 0.08 * Math.max(0, wave - 1);
}
/**
 * Quái thích nghi: a stronger team (better weapons, more cards, awakened classes) faces tougher
 * monsters. `power` per player: tier × 0.1 + cards × 0.025 + 0.15 if awakened; health × (1 + avg), ≤ ×1.5 (bosses get half of it).
 */
export function adaptiveHpMul(players: ReadonlyArray<{ tier: number; cards: number; awakened: boolean }>): number {
  if (players.length === 0) return 1;
  // Geared-up teams meet tougher monsters (max tier + full cards + a class ≈ ×2.3).
  const avg = players.reduce((a, p) => a + p.tier * 0.16 + p.cards * 0.035 + (p.awakened ? 0.2 : 0), 0) / players.length;
  return Math.min(2.4, 1 + avg);
}
/**
 * Quái thích nghi theo tốc độ dọn đợt: after a normal wave, the average time its monsters lived —
 * under `fastLife` s (dying as they come out) → ×(1 + heat) health grows by `fastStep`, under
 * `quickLife` by `quickStep`; over `slowLife` s or more than `easeGateLoss` of the gates lost → it eases.
 */
export const ADAPT = { fastLife: 5, fastStep: 0.3, quickLife: 8, quickStep: 0.15, slowLife: 14, easeGateLoss: 0.25, ease: 0.2, max: 4 } as const;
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
export const SLIME_KING = paced({ hopEvery: 4.5, hopSeconds: 0.8, hopHeight: 3, slamRadius: 4, damage: 25, knock: 10, splitCount: 3, deathSplit: 5 } as const);

/** Host setting: how many waves (a boss every BOSS_EVERY waves, the last wave is always a boss). */
export const CASTLE_WAVE_OPTIONS = [5, 10, 15, 20] as const;
export const CASTLE_DEFAULT_WAVES = 10;
/** Two normal waves, then a boss (waves 3, 6, 9…); the last wave is always Thiên Đế. */
export const BOSS_EVERY = 3;
/** Difficulty climbs in stages of this many waves (monster health, extra kinds). */
export const STAGE_WAVES = 5;

export function castleWaveCount(v: number): number {
  return (CASTLE_WAVE_OPTIONS as readonly number[]).includes(v) ? v : CASTLE_DEFAULT_WAVES;
}

export function isBossWave(wave: number, waves?: number): boolean {
  return wave > 0 && (wave % BOSS_EVERY === 0 || (waves !== undefined && wave >= waves));
}

/** Round time limit for a castle with this many waves (generous: waves end when cleared). */
export function castleTimeLimit(waves: number): number {
  // Each normal wave comes in two lots now (see WAVE_SURGES): about twice the time.
  return waves * 130 + 60;
}

export interface WaveSpawn {
  kind: MonsterKind;
  count: number;
  /** HP multiplier (later stages are tougher). */
  hpMul: number;
}

/**
 * Đợt theo chủ đề: the non-boss waves go through these themes in order (then around again,
 * tougher), each with its own monster mix and a banner.
 */
export interface WaveTheme {
  name: string;
  /** Night falls (dark, foggy) for this wave, with its own sky colour. */
  night?: boolean;
  sky?: number;
  /** Đêm Xác Sống: the dead (skeletons, archers, shields) get back up once. */
  undead?: boolean;
  /** Đêm Cá Mập: the sharks go wild (leap at the moat banks too). */
  sharks?: boolean;
  /** Monsters per player (scaled by wave / stage). */
  mix: ReadonlyArray<readonly [MonsterKind, number]>;
}
export const WAVE_THEMES: readonly WaveTheme[] = [
  { name: '', mix: [['SLIME', 2.6], ['WASP', 0.8]] },
  { name: '', mix: [['SLIME', 1.4], ['SKELETON', 1.4], ['ARCHER', 0.6], ['SPIDER', 0.4]] },
  { name: '🐝 BẦY ONG ĐỘC!', mix: [['SKELETON', 1.2], ['SHIELD', 0.5], ['WASP', 3.2], ['BAT', 0.8]] },
  { name: '', mix: [['SKELETON', 1.2], ['SHIELD', 0.6], ['SHAMAN', 0.35], ['MOLE', 0.6], ['THROWER', 0.2], ['BOMBER', 0.4]] },
  { name: '💀 BẦU TRỜI ĐẦU LÂU!', mix: [['SLIME', 1.4], ['BOMBER', 0.6], ['SKULL', 0.9], ['BAT', 1], ['ARCHER', 0.6]] },
  { name: '👻 ĐÊM HỒN MA!', night: true, sky: 0x0c2240, mix: [['GHOST', 0.9], ['SKULL', 0.5], ['BAT', 1.2], ['SKELETON', 1], ['SHAMAN', 0.3]] },
  { name: '🌙 ĐÊM TITAN!', night: true, sky: 0x3a0c0c, mix: [['TITAN_S', 1.1], ['TITAN_L', 0.3], ['SKELETON', 0.8], ['ARCHER', 0.4]] },
  { name: '🪨 ĐỢT CÔNG THÀNH!', mix: [['YETI', 0.35], ['THROWER', 0.45], ['SHIELD', 0.8], ['BOMBER', 0.6], ['SKELETON', 1], ['SHAMAN', 0.3]] },
  { name: '🕷 Ổ NHỆN!', mix: [['SPIDER', 1.3], ['MOLE', 0.8], ['ARCHER', 0.8], ['WASP', 1], ['SKELETON', 0.8]] },
  { name: '🐺 ĐÊM SÓI!', night: true, sky: 0x1c2c4e, mix: [['WOLF', 1.8], ['WOLF_ALPHA', 0.12], ['SKELETON', 0.6], ['ARCHER', 0.3]] },
  { name: '🦈 ĐÊM CÁ MẬP!', night: true, sky: 0x08283a, sharks: true, mix: [['SLIME', 1.5], ['SKELETON', 1.3], ['BOMBER', 0.6], ['SHIELD', 0.5], ['MOLE', 0.4]] },
  { name: '🪞 ĐÊM CỦA KẺ SAO CHÉP!', night: true, sky: 0x2a2008, mix: [['MIMIC', 1.3], ['MIMIC_SHOT', 0.8], ['MIMIC_L', 0.22], ['SKELETON', 0.5]] },
  { name: '💀 ĐÊM XÁC SỐNG!', night: true, sky: 0x0f2a1a, undead: true, mix: [['SKELETON', 1.8], ['ARCHER', 0.7], ['SHIELD', 0.5], ['GHOST', 0.3], ['SHAMAN', 0.2]] },
];
/** Themes of the first two waves stay put (easy start); the rest are shuffled per match. */
export const FIXED_THEMES = 2;
/** A theme order for one match: 0, 1, then the others shuffled with `rng`. */
export function shuffleThemes(rng: () => number): number[] {
  const rest = WAVE_THEMES.map((_, i) => i).slice(FIXED_THEMES);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  return [...Array.from({ length: FIXED_THEMES }, (_, i) => i), ...rest];
}

/** Every 3rd wave is a night (unless it is a boss wave). */
export const NIGHT_EVERY = 3;
/** Nights fall on the wave before each boss (2, 5, 8…). */
export function isNightWave(wave: number): boolean {
  return wave > 0 && wave % NIGHT_EVERY === NIGHT_EVERY - 1 && !isBossWave(wave);
}

/** The night sky of `wave` (0 = day). */
export function nightSky(wave: number, order?: readonly number[]): number {
  const th = waveTheme(wave, order);
  return th?.night ? th.sky ?? 0x0e1426 : 0;
}

/** Which theme a (non-boss) wave uses: the n-th non-boss wave → WAVE_THEMES[n % length]. */
export function waveTheme(wave: number, order?: readonly number[]): WaveTheme | null {
  if (isBossWave(wave) || wave < 1) return null;
  // Day and night themes take turns: every NIGHT_EVERY-th wave is a night (bosses keep theirs).
  const seq = order ?? WAVE_THEMES.map((_, i) => i);
  const days = seq.filter((i) => !WAVE_THEMES[i]!.night);
  const nights = seq.filter((i) => WAVE_THEMES[i]!.night);
  let d = 0;
  let n = 0;
  for (let w = 1; w < wave; w++) {
    if (isBossWave(w)) continue;
    if (isNightWave(w)) n++;
    else d++;
  }
  return WAVE_THEMES[isNightWave(wave) ? nights[n % nights.length]! : days[d % days.length]!]!;
}

/** Hỏa Long boss wave: this many dragons at once, each with this share of a boss's health. */
export const DRAGON_FLIGHT = 3;
export const DRAGON_FLIGHT_HP = 0.75;

/** Monsters of wave `wave` (1-based) for `players` players. Every 5th wave is a boss. */
export function castleWave(wave: number, players: number, waves = 99, order?: readonly number[], bosses?: readonly MonsterKind[]): WaveSpawn[] {
  const stage = Math.floor((wave - 1) / STAGE_WAVES); // 0 for waves 1–5, 1 for 6–10…
  const hpMul = 1 + (wave - 1) * 0.3 + stage * 0.5;
  const n = Math.max(1, players);
  // About 30% more monsters than before (1.25 → 1.6 per player).
  const count = (perPlayer: number) => Math.max(1, Math.round(perPlayer * 1.5 * n * (1 + (wave - 1) * 0.08 + stage * 0.2)));
  if (isBossWave(wave, waves)) {
    const boss = bossFor(wave, waves, bosses);
    // Hỏa Long comes as a flight of DRAGON_FLIGHT, each a bit weaker.
    // Early on (before wave 6) the flight is one dragon short.
    const flight = boss === 'DRAGON' ? (wave < 6 ? DRAGON_FLIGHT - 1 : DRAGON_FLIGHT) : 1;
    // Early bosses (wave 3) come in a little weaker: full strength from wave 6.
    const early = Math.min(1, 0.4 + wave * 0.1);
    const out: WaveSpawn[] = [{ kind: boss, count: flight, hpMul: (1 + stage * 0.7) * early * (flight > 1 ? DRAGON_FLIGHT_HP : 1) }];
    if (stage > 0) out.push({ kind: 'BAT', count: count(0.5 + stage * 0.25), hpMul }, { kind: 'WASP', count: count(0.6), hpMul });
    return out;
  }
  const theme = waveTheme(wave, order)!;
  const out = theme.mix.map(([kind, per]) => ({ kind, count: count(per), hpMul }));
  // Later laps add a bit of everything else.
  if (stage >= 2) out.push({ kind: 'SHAMAN', count: count(0.2), hpMul }, { kind: 'SKULL', count: count(0.3), hpMul });
  // Keep the total sensible for a single player in the first wave.
  return out;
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
  // Low tiers swing / shoot a little slower, so each upgrade is felt in the hand too.
  // Kept flat on purpose: tiers, cards, the ghost twin and Pháp Tướng all multiply together.
  // Higher tiers no longer swing faster (they hit harder instead).
  { name: 'Thường', color: '#d9d9e3', mul: 1, speed: 1.2 },
  { name: 'Hiếm', color: '#3aa0ff', mul: 1.25, speed: 1.15 },
  { name: 'Huyền thoại', color: '#c77dff', mul: 1.5, speed: 1.1 },
  { name: 'Truyền thuyết', color: '#ffb020', mul: 1.8, speed: 1.08 },
  { name: 'Thần Thoại', color: '#ff3b4f', mul: 2.1, speed: 1.06 },
  { name: 'Pháp Tướng', color: '#ffe14d', mul: 2.4, speed: 1.05 },
];
export const MAX_TIER = RARITIES.length - 1;
/** Truyền thuyết: the highest drop / shop tier, unlocks the weapon's ultimate. Higher only by upgrading. */
export const ULT_TIER = 3;
/** Card pick: turn the Thức Tỉnh class card down (wait for another class). */
export const SKIP_CLASS = 'SKIP_CLASS';
/** Thần Thoại: a ghost twin of the weapon repeats every attack (ECHO.mul damage, ECHO.delay later). */
export const ECHO_TIER = 4;
export const ECHO = { mul: 0.4, delay: 0.16 } as const;
/**
 * Pháp Tướng (top weapon tier + Giáp Vàng): a giant glowing double of your character stands behind
 * you all the time — every attack of yours it repeats in giant size, and it takes part of the hits.
 */
export const AVATAR_TIER = 5;
/** Pháp Tướng: `slow` × attack cooldown and `heavy` × damage — fewer, much heavier blows. */
export const AVATAR = { armor: 3, reduce: 0.3, arcRadius: 5.5, arcHalf: 1.05, lineLen: 26, lineWidth: 1.3, mul: 1.1, napeMul: 2, slow: 1.35, heavy: 1.5 } as const;
/** Thiên Đế áp chế: while it lives, every player attacks `attack` × slower, hits `damage` ×, moves `move` ×. */
export const TD_PRESSURE = { attack: 2, damage: 0.8, move: 0.7 } as const;
/** Thiên Đế áp chế (kit ends ":G"): nobody flies — no flying mount, no wings — while it lives. */
export function kitPinned(kit: string | undefined): boolean {
  return kit !== undefined && kit.endsWith(':G');
}
export function hasAvatar(tier: number, armor: number, lost = 0): boolean {
  // `lost`: Thiên Đế took it (kit.lost) — gone for the rest of the match.
  return !lost && tier >= AVATAR_TIER && armor >= AVATAR.armor;
}
/** Gold to raise a weapon one tier with the shop's UPGRADE (the top two cost more). */
export function upgradePrice(tier: number): number {
  return tier >= 4 ? 160 : tier >= 3 ? 90 : 25;
}

/** Drop rarity: better odds in later waves. `r` is a uniform random number in [0, 1). */
export function rollRarity(wave: number, r: number): number {
  const w = [Math.max(20, 65 - wave * 2.5), 25, 6 + wave, 0.5 + wave * 0.35];
  const total = w.reduce((a, b) => a + b, 0);
  let x = r * total;
  for (let i = 0; i < w.length; i++) {
    x -= w[i]!;
    if (x < 0) return i;
  }
  return ULT_TIER;
}

// --- Weapon skill cards (after each wave) -----------------------------------------------------

export type PerkId =
  | 'POWER' | 'HASTE' | 'REACH' | 'CRIT' | 'TORNADO' | 'BOUNCE' | 'PIERCE'
  | 'VAMP' | 'BLAST' | 'FORGE' | 'ELEM' | 'KING';
export const PERK_IDS: readonly PerkId[] = ['POWER', 'HASTE', 'REACH', 'CRIT', 'TORNADO', 'BOUNCE', 'PIERCE', 'VAMP', 'BLAST', 'FORGE', 'ELEM', 'KING'];
/** Vua Vũ Khí: copies of the weapon in hand float beside you and repeat each attack (left first, then right). */
export const KING = { delay: 0.09, mul: 0.4, mulMax: 0.6, offset: 0.9 } as const;

/** Nguyên tố: 5 levels per element (the "Nâng Nguyên Tố" card); level 5 is the awakening. */
export const ELEMENT_MAX_LEVEL = 5;
/** Each element's 5 levels in Thủ Thành (CASTLE_ELEMENTS). */
export const ELEMENT_TIERS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.values(CASTLE_ELEMENTS).map((e) => [e.id, e.tiers]),
);
export const PERK_MAX = 3;
/** At most this many skill lines per player (Rèn Vũ Khí and Nâng Nguyên Tố do not count): pick a build. */
export const PERK_LINES_MAX = 5;
/** Skill lines (Rèn / Nâng Nguyên Tố left out) this player has. */
export function perkLines(perks: Partial<Record<string, number>>): number {
  return Object.entries(perks).filter(([id, n]) => id !== 'FORGE' && id !== 'ELEM' && (n ?? 0) > 0).length;
}
/** Thẻ Kỹ Năng in the shop: 60, 90, 130, 180, 240… (the `n`-th one bought, from 0). */
export function cardPrice(n: number): number {
  return 60 + 20 * n + 5 * n * (n + 1);
}

export interface PerkInfo {
  id: PerkId;
  name: string;
  color: string;
  desc: string;
  /** Ultimate unlocked at max level (none for FORGE). */
  ult?: { name: string; desc: string };
}

export const PERKS: Readonly<Record<PerkId, PerkInfo>> = {
  POWER: { id: 'POWER', name: 'Sức Mạnh', color: '#ff5a4f', desc: '+15% sát thương', ult: { name: 'Địa Chấn', desc: 'Dậm đất, quái quanh 6m văng & mất máu' } },
  HASTE: { id: 'HASTE', name: 'Tốc Đánh', color: '#ffd23f', desc: 'Đánh nhanh hơn 7%', ult: { name: 'Bão Đạn', desc: 'Bắn 12 tia ra mọi hướng' } },
  REACH: { id: 'REACH', name: 'Tầm Xa', color: '#3ad1ff', desc: '+25% tầm đánh; cấp 3: bắn xuyên', ult: { name: 'Mưa Tên', desc: 'Trúng mọi quái trong 15m (cả rồng bay)' } },
  CRIT: { id: 'CRIT', name: 'Chí Mạng', color: '#c77dff', desc: '+15% cơ hội x2 sát thương', ult: { name: 'Thiên Lôi', desc: 'Sét đánh 5 quái máu cao nhất' } },
  TORNADO: { id: 'TORNADO', name: 'Lốc Kiếm', color: '#7bffb0', desc: 'Đòn cận chiến thả lốc xoáy bay thẳng, cuốn quái (cấp cao: thả thường hơn)' },
  BOUNCE: { id: 'BOUNCE', name: 'Đạn Nảy', color: '#ffa94d', desc: 'Đạn/tên trúng quái nảy sang thêm 1 con mỗi cấp' },
  PIERCE: { id: 'PIERCE', name: 'Thương Xuyên Thấu', color: '#ff7bd5', desc: 'Đòn cận chiến đâm xuyên một đường dài, trúng mọi quái trên đường' },
  VAMP: { id: 'VAMP', name: 'Hút Máu', color: '#ff4f6d', desc: 'Mỗi đòn trúng hồi máu (cấp 3: hồi cả đồng đội gần)' },
  BLAST: { id: 'BLAST', name: 'Bùng Nổ', color: '#ff5a2f', desc: 'Quái bạn giết nổ tung, gây sát thương lan' },
  KING: { id: 'KING', name: 'Vua Vũ Khí', color: '#ffd23f', desc: 'Vũ khí đang cầm nhân bản bay bên cạnh, đánh theo bạn (cấp 1: 1 bản trái · cấp 2: thêm bản phải · cấp 3: bản sao mạnh hơn)' },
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
  FIST: 'POWER', SWORD: 'POWER', BOW: 'REACH', GUN: 'HASTE', CROSSBOW: 'CRIT', SHOTGUN: 'HASTE', STAFF: 'REACH',
  AXE: 'POWER', MINIGUN: 'HASTE', FROSTER: 'CRIT', LASER: 'REACH', GAUNTLET: 'CRIT', FLYSWORD: 'HASTE', SEAL: 'POWER', SHURIKEN: 'CRIT', BATMON: 'POWER', KATANA: 'CRIT', LONGSWORD: 'POWER',
  TITANFIST: 'POWER', MACE: 'POWER', DRAGONBOW: 'REACH', DRAGONBLADE: 'POWER', WEBBOW: 'REACH', CLAW: 'HASTE', DARKSTAFF: 'CRIT', KIEPSWORD: 'CRIT',
};

/** Ultimates this player can fire (all maxed perk lines, plus the weapon's own at Truyền thuyết). */
export function ultimatesFor(perks: Partial<Record<PerkId, number>>, weapon: WeaponId, tier: number): PerkId[] {
  const out = PERK_IDS.filter((id) => PERKS[id].ult && (perks[id] ?? 0) >= PERK_MAX);
  if (tier >= ULT_TIER && weapon !== 'FIST' && !out.includes(WEAPON_ULT[weapon])) out.push(WEAPON_ULT[weapon]);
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

/** Players' weapons swing this much slower again on top of PACE (monsters keep PACE). */
export const WEAPON_PACE = 1.1;
/** Thẻ vũ khí per level: Sức Mạnh +damage, Tốc Độ −cooldown. */
export const CARD_FX = { power: 0.15, haste: 0.07 } as const;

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
  const power = r.mul * (1 + CARD_FX.power * (perks.POWER ?? 0));
  const reach = 1 + 0.25 * (perks.REACH ?? 0);
  return {
    damage: w.damage * power,
    cooldown: w.cooldown * r.speed * (1 - CARD_FX.haste * (perks.HASTE ?? 0)) * PACE * WEAPON_PACE,
    range: w.range * reach,
    arc: w.arc,
    ranged: w.ranged,
    crit: 0.15 * (perks.CRIT ?? 0),
    pierce: (perks.REACH ?? 0) >= PERK_MAX,
    power,
  };
}

/** Dragon boss rhythm. */
export const DRAGON = paced({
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
} as const);

/** Monster contact with players: knockback speed and stun. */
export const MONSTER_HIT = { knockback: 9, stun: 0.6, cooldown: 1.4 * PACE } as const;

/** Player health in Thủ Thành: monsters hurt, at 0 you go down until a teammate revives you. */
export const PLAYER_HP = {
  max: 100,
  /** Damage by source. */
  hit: {
    SLIME: 10, SKELETON: 14, BAT: 8, ARCHER: 6, SHIELD: 16, BOMBER: 10, DRAGON: 22, MINOTAUR: 35, SLIME_KING: 25, COLOSSUS: 30,
    WASP: 5, SKULL: 8, GHOST: 12, SPIDER: 12, SPIDERLING: 6, THROWER: 22, SHAMAN: 8, MOLE: 12, YETI: 26, TITAN_S: 16, TITAN_L: 28, WOLF: 9, WOLF_ALPHA: 18, THIEN_DE: 28,
    MIMIC: 14, MIMIC_SHOT: 9, MIMIC_L: 26, SPIDER_QUEEN: 24, WOLF_KING: 22, DARK_LORD: 16,
  } as Record<MonsterKind, number>,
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

