import { paced } from './pace.ts';
import type { GuardId, MonsterKind, WeaponId } from './castle.ts';

/**
 * Đồ boss (Thủ Thành): each boss drops its own weapons, shields and phụ kiện. After the boss falls
 * the team drafts them in order of cống hiến (damage to the boss + support), a few seconds each;
 * whoever gets nothing is paid in gold.
 */

/** Phụ kiện: as many as you collect, all worn at once. */
export type AccessoryId = 'HORN' | 'WINGS' | 'EGGS' | 'SILK' | 'SPIRIT' | 'FANG' | 'SOAR' | 'PILL';
export const ACCESSORIES: Readonly<Record<AccessoryId, { name: string; color: string; desc: string }>> = {
  HORN: { name: 'Vòng Sừng', color: '#c8743a', desc: 'Chạy liên tục 1,5 giây thì tự lao húc về phía trước, hất văng quái trên đường' },
  WINGS: { name: 'Cánh Hỏa Long', color: '#ff6a2f', desc: '+15% tốc chạy; nhảy đôi bay xa hơn và rơi chậm' },
  EGGS: { name: 'Túi Trứng Nhện', color: '#b0e05a', desc: 'Hạ quái có 35% nở ra nhện con phe mình, cắn quái trong 8 giây' },
  SILK: { name: 'Áo Choàng Tơ', color: '#dfe6f0', desc: 'Miễn tơ nhện và kén; quái đánh bạn ở gần bị quấn tơ 1 giây' },
  SPIRIT: { name: 'Linh Hồn Sói', color: '#9fe8ff', desc: 'Một sói hồn ma luôn đi theo, tự cắn quái gần bạn' },
  FANG: { name: 'Nanh Tru', color: '#c9d6ff', desc: 'Cứ 20 giây tự tru: đồng đội gần +20% tốc chạy và tốc đánh trong 5 giây' },
  SOAR: { name: 'Phi Thăng Linh Dực', color: '#ffe9a0', desc: 'Đôi cánh sáng: hết nhảy đôi thì nhấn nhảy lần nữa để bay; Space lên cao, C hạ xuống (thấp nhất thì đáp đất)' },
  PILL: { name: 'Độ Kiếp Đan', color: '#ff9adf', desc: 'Gục xuống thì tự đứng dậy ngay với nửa máu — mỗi đợt một lần' },
};
export function isAccessoryId(v: unknown): v is AccessoryId {
  return typeof v === 'string' && v in ACCESSORIES;
}

/** A loot entry: a weapon (W:), a shield (G:) or a phụ kiện (A:). */
export type LootId = `W:${WeaponId}` | `G:${GuardId}` | `A:${AccessoryId}`;

/** What each boss drops (the final boss gives a title instead). */
export const BOSS_LOOT: Readonly<Partial<Record<MonsterKind, readonly LootId[]>>> = {
  COLOSSUS: ['W:TITANFIST', 'G:C'],
  MINOTAUR: ['W:MACE', 'A:HORN'],
  DRAGON: ['W:DRAGONBOW', 'W:DRAGONBLADE', 'A:WINGS'],
  SPIDER_QUEEN: ['W:WEBBOW', 'A:EGGS', 'A:SILK'],
  WOLF_KING: ['W:CLAW', 'A:SPIRIT', 'A:FANG'],
  DARK_LORD: ['W:DARKSTAFF', 'G:D'],
  THIEN_KIEP: ['W:KIEPSWORD', 'A:SOAR', 'A:PILL', 'G:K'],
};

/**
 * Hồn Binh: the boss weapons carry the boss's soul — a ghost of that boss stays beside you (from
 * Truyền thuyết). Every landed hit charges it (by the weapon's cooldown, `chargeNeed` s in all); when
 * full it does its signature move once. The more monsters you kill, the bigger and stronger it grows:
 * from `sizeMin` of the boss's size to the boss's full size at `fullKills` kills.
 */
export const HON_BINH: Readonly<Partial<Record<WeaponId, MonsterKind>>> = {
  TITANFIST: 'COLOSSUS', MACE: 'MINOTAUR', DRAGONBOW: 'DRAGON', DRAGONBLADE: 'DRAGON', WEBBOW: 'SPIDER_QUEEN', CLAW: 'WOLF_KING', DARKSTAFF: 'DARK_LORD', KIEPSWORD: 'THIEN_KIEP',
};
export function isHonBinh(weapon: string): boolean {
  return weapon in HON_BINH;
}
export const HON_BINH_FX = {
  /** Seconds of attacking to fill the soul, the least wait between two moves, how long the ghost is busy. */
  chargeNeed: 4, cooldown: 2, seconds: 1.5,
  /** Growth: kills to reach the boss's full size; size / damage / reach at the start (full size = ×1; damage up to `powerMax`). */
  /** The soul also fights by itself: a bite every `autoEvery` s for `autoMul` × the weapon's damage (× its growth). */
  autoEvery: 1.1, autoMul: 0.8,
  fullKills: 30, sizeMin: 0.3, powerMin: 0.7, powerMax: 1.5, areaMin: 0.75,
  stompRadius: 6, stompMul: 3,
  chargeLen: 10, chargeWidth: 2, chargeMul: 3,
  fireLen: 14, fireWidth: 3, fireMul: 2.5, fireBurn: 3,
  webAt: 8, webRadius: 5, webRoot: 3, webMul: 1.5,
  pounces: 3, pounceRange: 12, pounceMul: 2.5,
  raise: 3, raiseRadius: 10, burstRadius: 4, burstMul: 2,
  kiepOrbs: 5, kiepRange: 16, kiepMul: 2,
} as const;
/** Which ghost each boss kind is drawn as (index sent with the flash). */
export const HON_BINH_KINDS: readonly MonsterKind[] = ['COLOSSUS', 'MINOTAUR', 'DRAGON', 'SPIDER_QUEEN', 'WOLF_KING', 'DARK_LORD', 'THIEN_KIEP'];
/** The soul's growth after `kills` kills: progress 0–1, size (× the boss's own size), damage and reach multipliers. */
export function honBinhSoul(kills: number): { progress: number; size: number; power: number; area: number } {
  const g = Math.max(0, Math.min(1, kills / HON_BINH_FX.fullKills));
  const F = HON_BINH_FX;
  return { progress: g, size: F.sizeMin + (1 - F.sizeMin) * g, power: F.powerMin + (F.powerMax - F.powerMin) * g, area: F.areaMin + (1 - F.areaMin) * g };
}

/** One line on what each boss weapon does (draft cards, shop). */
export const BOSS_WEAPON_DESC: Readonly<Partial<Record<WeaponId, string>>> = {
  TITANFIST: 'Mỗi cú đấm tạo vòng chấn động; cứ 4 cú ném một tảng đá',
  MACE: 'Mỗi đòn làm choáng; đòn thứ 3 đập đất hất tung quái',
  DRAGONBOW: 'Tên trúng thì nổ lửa và đốt cháy quái quanh đó',
  DRAGONBLADE: 'Mỗi nhát chém phóng một sóng lửa bay xa',
  WEBBOW: 'Tên trói quái 1 giây; phát thứ 5 tung lưới trùm cả vùng',
  CLAW: 'Đánh rất nhanh, đòn thứ 3 gây chảy máu; mạnh hơn 30% ban đêm',
  DARKSTAFF: 'Quái chết vì trượng sống dậy thành xương binh phe bạn 10 giây',
  KIEPSWORD: 'Mây sấm lơ lửng trên đầu; nhát chém trúng phóng sét chuyền qua 4 quái, cứ 3 nhát một tia thiên lôi giáng xuống choáng cả vùng; hồn Thiên Kiếp Sứ thả loạt cầu nguyên tố',
};

/** Name, what kind of item, what it does and its colour, for a loot entry. */
export function lootInfo(id: string, weapons: Readonly<Record<string, { name: string }>>, guards: Readonly<Record<string, { name: string; desc: string }>>): { name: string; kind: string; desc: string; color: string } {
  const [k, v = ''] = id.split(':');
  if (k === 'W') return { name: weapons[v]?.name ?? v, kind: 'Hồn Binh', desc: `${BOSS_WEAPON_DESC[v as WeaponId] ?? ''}. Hồn boss đồng hành: mỗi đòn nạp cho hồn, đủ nạp thì tự ra đòn; giết càng nhiều quái hồn càng to và mạnh`, color: '#ff3b8a' };
  if (k === 'G') return { name: guards[v]?.name ?? v, kind: 'Khiên', desc: guards[v]?.desc ?? '', color: '#9fb3d6' };
  const a = ACCESSORIES[v as AccessoryId];
  return { name: a?.name ?? v, kind: 'Phụ kiện', desc: a?.desc ?? '', color: a?.color ?? '#ffffff' };
}

/** Kết Giới: a see-through cube that holds monsters (Không Gian level 3, Phong Ấn at Truyền thuyết). */
export const KET_GIOI = { radius: 3, seconds: 3, bossMul: 0.3 } as const;

/** The three newer mid bosses. */
export const LORDS = paced({
  queenWebEvery: 6, queenWebRange: 20,
  /** Mạng Nhện Chúa: every few seconds she reels everyone in range to her feet and holds them `queenMassRoot` s. */
  queenMassEvery: 16, queenMassFirst: 8, queenMassRange: 40, queenMassRoot: 5, queenBroodEvery: 8, queenBrood: 3, queenBroodLate: 5,
  wolfPounceEvery: 5, wolfPounceRange: 14, wolfPounceRadius: 2.6, wolfPounceDamage: 20, wolfHowlEvery: 12, wolfPack: 4, wolfNight: 0x0c1436,
  lordBlinkEvery: 8, lordWardEvery: 6, lordWardRange: 14, lordWardFrac: 0.3, lordRaiseEvery: 10, lordRaise: 4,
  lordBoltEvery: 2.2, lordBoltRange: 24, lordBoltSpeed: 14, lordBoltRadius: 1.6, lordBoltDamage: 16, lordStand: 11, lordMimics: 3,
} as const);

/** Tuning of the boss items. */
export const RELIC = {
  /** Boss weapons come at this tier (Truyền thuyết). */
  weaponTier: 3,
  /** Kiếp Lôi Thuẫn: lightning through 3 monsters (× weapon damage) at most every `kiepShieldEvery` s. */
  kiepShieldEvery: 0.8, kiepShieldMul: 1.2, kiepShieldRange: 8,
  /**
   * Thiên Kiếp Lôi Kiếm: the first monster it hits sends lightning on through up to `kiepChain` more,
   * each within `kiepArc` m of the last (first jump × `kiepArcMul`, then × `kiepChainFall` each). Every
   * `kiepStrikeEvery`-th hit marks the spot; `kiepStrikeDelay` s later a thunderbolt falls from the storm
   * cloud over you — `kiepStrikeMul` × damage in `kiepStrikeRadius` m, and stuns.
   */
  kiepArc: 6, kiepArcMul: 0.7, kiepChain: 4, kiepChainFall: 0.8,
  kiepStrikeEvery: 3, kiepStrikeDelay: 1.2, kiepStrikeRadius: 3.2, kiepStrikeMul: 2.5,
  /** Độ Kiếp Đan: back up at once with this share of health, once a wave. */
  pillHp: 0.5,
  /** Draft: seconds per pick; gold for those left without an item (× their share of the cống hiến). */
  /**
   * No timer on a person's pick: the break waits for it. Only someone gone this long (AFK) gets the
   * best item left, so the match can't hang.
   */
  pickSeconds: 240,
  leftoverGold: 60,
  /** Cống hiến: a revive during a boss fight counts as this share of the bosses' health. */
  reviveShare: 0.05,
  // Weapons.
  titanRing: 3, titanRingMul: 0.5, titanRockEvery: 4, titanRockRange: 12, titanRockRadius: 2.5, titanRockMul: 2,
  maceStun: 0.6, maceEvery: 3, maceSlam: 4, maceSlamMul: 1.5,
  dragonBlast: 2.2, dragonBlastMul: 0.6, dragonBurn: 3,
  dragonWave: 9, dragonWaveMul: 0.7,
  webRoot: 1, webEvery: 5, webNet: 3, webNetRoot: 2,
  clawBleedEvery: 3, clawBleedDps: 1.2, clawBleedSeconds: 3, clawNightMul: 1.3,
  darkRaiseSeconds: 10, darkRaiseMax: 3,
  // Shields.
  colossusBashRadius: 3.5, colossusBashKnock: 2, colossusBashEvery: 1.5,
  darkShieldEvery: 30, darkShield: 30,
  // Phụ kiện.
  hornRun: 1.5, hornEvery: 4, hornDash: 5, hornMul: 2, hornWidth: 1.6,
  wingsSpeed: 0.15,
  eggChance: 0.35, eggSeconds: 8, eggMax: 4,
  silkRoot: 1,
  fangEvery: 20, fangRange: 8, fangSeconds: 5, fangMul: 1.2,
  /** Allies (spirit wolf, spiderlings, skeletons): bite damage as a share of the owner's weapon. */
  allyMul: 0.5,
} as const;

/** Name of a loot entry for the draft panel. */
export function lootKind(id: string): 'W' | 'G' | 'A' {
  return id[0] as 'W' | 'G' | 'A';
}

/**
 * The draft, synced as one string: "items|order|turn|until" — items left ("W:MACE,A:HORN"), the
 * players in pick order ("p1,p2"), whose turn (index into order), when that turn ends (game time).
 */
export interface LootDraft {
  items: string[];
  order: string[];
  turn: number;
  until: number;
}
export function parseDraft(s: string): LootDraft | null {
  if (!s) return null;
  const [items, order, turn, until] = s.split('|');
  return { items: items ? items.split(',') : [], order: order ? order.split(',') : [], turn: Number(turn) || 0, until: Number(until) || 0 };
}
export function formatDraft(d: LootDraft): string {
  return `${d.items.join(',')}|${d.order.join(',')}|${d.turn}|${d.until.toFixed(2)}`;
}
