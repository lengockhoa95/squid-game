import type { GemId, PerkId } from './castle.ts';

/** A class requirement: a maxed card line, or a gem set in a weapon in your bag (GEM_ICE…). */
export type ClassNeed = PerkId | `GEM_${GemId}`;

/**
 * Thức Tỉnh (Thủ Thành): max out two card lines and you can awaken into a class. A class changes
 * your basic attack (passive) and gives a skill on R. One class per player per round.
 */
export type ClassId =
  | 'ELEM_BLADE' | 'ARCHMAGE' | 'WINDBLADE' | 'SPEAR_GOD' | 'VOLT_GUNNER' | 'BLOOD_FIEND' | 'PALADIN' | 'FROST_ASSASSIN'
  | 'INFERNO' | 'ARTILLERY' | 'SHADOW_BLADE' | 'THUNDER_GOD' | 'FROSTFIRE' | 'DEADEYE' | 'BLACKSMITH' | 'SEALER';

export interface ClassInfo {
  id: ClassId;
  name: string;
  color: string;
  /** Two requirements: card lines to max out, or gems in your weapons. */
  needs: readonly [ClassNeed, ClassNeed];
  passive: string;
  skill: { name: string; desc: string; cooldown: number };
}

export const CLASS_IDS: readonly ClassId[] = [
  'ELEM_BLADE', 'ARCHMAGE', 'WINDBLADE', 'SPEAR_GOD', 'VOLT_GUNNER', 'BLOOD_FIEND', 'PALADIN', 'FROST_ASSASSIN',
  'INFERNO', 'ARTILLERY', 'SHADOW_BLADE', 'THUNDER_GOD', 'FROSTFIRE', 'DEADEYE', 'BLACKSMITH', 'SEALER',
];

export const CLASSES: Readonly<Record<ClassId, ClassInfo>> = {
  ELEM_BLADE: {
    id: 'ELEM_BLADE', name: 'Kiếm Sĩ Nguyên Tố', color: '#7be0ff', needs: ['ELEM', 'HASTE'],
    passive: 'Mỗi đòn bắn ra một vệt chém mang nguyên tố đang cầm, bay 8m xuyên quái',
    skill: { name: 'Nguyên Tố Trảm', desc: '5 vệt chém khổng lồ hình quạt, bay 12m xuyên quái', cooldown: 12 },
  },
  ARCHMAGE: {
    id: 'ARCHMAGE', name: 'Pháp Sư Hủy Diệt', color: '#c77dff', needs: ['ELEM', 'POWER'],
    passive: '25% mỗi đòn tự tung nguyên tố (bậc hiện tại) vào mục tiêu, không tốn hồi chiêu',
    skill: { name: 'Thiên Tai', desc: 'Tung nguyên tố bậc 5 tại chỗ ngắm (đã bậc 5: tung 2 lần)', cooldown: 20 },
  },
  WINDBLADE: {
    id: 'WINDBLADE', name: 'Vũ Kiếm Phong Thần', color: '#7bffb0', needs: ['TORNADO', 'HASTE'],
    passive: 'Mỗi nhát vung tạo vòng gió quanh người, chém & đẩy quái xung quanh',
    skill: { name: 'Phong Bạo', desc: 'Chém ra 3 vùng xoáy bay vòng quanh bạn 6 giây, cuốn quái vào và xay nát', cooldown: 15 },
  },
  SPEAR_GOD: {
    id: 'SPEAR_GOD', name: 'Thương Thần', color: '#ff7bd5', needs: ['PIERCE', 'REACH'],
    passive: 'Mỗi đòn phóng thêm ngọn giáo ánh sáng dài 15m xuyên cả hàng quái',
    skill: { name: 'Thiên Thương', desc: 'Giáo khổng lồ từ trời cắm xuống chỗ ngắm: nổ 5m, ghim choáng 2 giây', cooldown: 14 },
  },
  VOLT_GUNNER: {
    id: 'VOLT_GUNNER', name: 'Lôi Xạ Thủ', color: '#ffe14a', needs: ['BOUNCE', 'GEM_VOLT'],
    passive: 'Đòn trúng phóng sét nảy dây chuyền qua 5 quái',
    skill: { name: 'Lưới Sét', desc: 'Quả cầu sét tại chỗ ngắm, 4 giây giật 6 tia mỗi 0,3 giây', cooldown: 14 },
  },
  BLOOD_FIEND: {
    id: 'BLOOD_FIEND', name: 'Huyết Ma', color: '#ff2a4a', needs: ['VAMP', 'POWER'],
    passive: 'Càng ít máu càng mạnh (tới x2 sát thương)',
    skill: { name: 'Huyết Ma Hóa', desc: 'Đổi 30% máu: 8 giây to lớn, x2 sát thương, x3 hút máu; hết giờ nổ máu', cooldown: 20 },
  },
  PALADIN: {
    id: 'PALADIN', name: 'Thánh Kỵ Sĩ', color: '#ffe9a0', needs: ['VAMP', 'ELEM'],
    passive: 'Đòn trúng hồi máu đồng đội quanh 6m; hồi sinh đồng đội nhanh x3',
    skill: { name: 'Thánh Vực', desc: 'Vòng thánh 8m 6 giây: hồi máu, dựng dậy đồng đội gục; quái chậm & mất máu', cooldown: 25 },
  },
  FROST_ASSASSIN: {
    id: 'FROST_ASSASSIN', name: 'Sát Thủ Băng', color: '#9ff0ff', needs: ['CRIT', 'GEM_ICE'],
    passive: 'Chí mạng vào quái đang đóng băng: vỡ tan ngay (trừ boss)',
    skill: { name: 'Băng Ảnh Tập Kích', desc: 'Lướt qua 6 quái gần nhất: mỗi con ăn chí mạng và đóng băng', cooldown: 12 },
  },
  INFERNO: {
    id: 'INFERNO', name: 'Hỏa Ngục Sứ', color: '#ff7a2f', needs: ['BLAST', 'GEM_FIRE'],
    passive: 'Quái chết khi đang cháy nổ lan lửa sang quái gần (dây chuyền)',
    skill: { name: 'Thiên Thạch', desc: 'Thiên thạch rơi xuống chỗ ngắm, nổ 7m, biển lửa 5 giây', cooldown: 18 },
  },
  ARTILLERY: {
    id: 'ARTILLERY', name: 'Pháo Binh', color: '#ff5a2f', needs: ['BLAST', 'POWER'],
    passive: 'Mọi đòn trúng tạo vụ nổ nhỏ tại chỗ trúng',
    skill: { name: 'Pháo Kích', desc: 'Đánh dấu vùng 8m: 2 giây sau 10 quả pháo dội xuống', cooldown: 16 },
  },
  SHADOW_BLADE: {
    id: 'SHADOW_BLADE', name: 'Kiếm Khách Ảnh', color: '#8a7bff', needs: ['CRIT', 'HASTE'],
    passive: 'Chí mạng để lại bóng ảnh đánh lặp lại đòn đó',
    skill: { name: 'Vạn Ảnh', desc: '4 bóng ảnh quanh bạn 6 giây, lặp lại mọi đòn (mỗi bóng 50%)', cooldown: 15 },
  },
  THUNDER_GOD: {
    id: 'THUNDER_GOD', name: 'Lôi Thần', color: '#fff27a', needs: ['POWER', 'GEM_VOLT'],
    passive: 'Cứ đòn thứ 3 sét giáng xuống, đánh vùng quanh mục tiêu',
    skill: { name: 'Lôi Thần Giáng', desc: 'Lao tới chỗ ngắm cùng cột sét: nổ 6m, choáng 2 giây, 5 giây sét tự đánh quanh bạn', cooldown: 16 },
  },
  FROSTFIRE: {
    id: 'FROSTFIRE', name: 'Băng Hỏa Song Tuyệt', color: '#ff9adf', needs: ['GEM_ICE', 'GEM_FIRE'],
    passive: 'Đánh xen kẽ băng/lửa; quái dính cả hai bị Sốc Nhiệt x3 sát thương',
    skill: { name: 'Băng Hỏa Luân', desc: 'Cầu băng và cầu lửa xoay quanh bạn 6 giây, chạm cả hai thì nổ Sốc Nhiệt', cooldown: 15 },
  },
  DEADEYE: {
    id: 'DEADEYE', name: 'Thần Xạ', color: '#6ff7ff', needs: ['REACH', 'CRIT'],
    passive: '+25% chí mạng, đạn xuyên mọi quái',
    skill: { name: 'Phát Bắn Định Mệnh', desc: 'Giữ R ngắm (zoom), thả ra: tia xuyên cả bản đồ, chắc chắn chí mạng x6, bắn được rồng bay', cooldown: 14 },
  },
  BLACKSMITH: {
    id: 'BLACKSMITH', name: 'Đại Thợ Rèn', color: '#ffb020', needs: ['FORGE', 'POWER'],
    passive: 'Rèn được lên Truyền thuyết; đánh trúng có 10% rơi vàng',
    skill: { name: 'Lò Rèn Chiến Trường', desc: 'Lò rèn 8 giây: đồng đội gần +50% sát thương, đòn đánh đốt cháy; cổng gần nhất sửa 20%', cooldown: 25 },
  },
  SEALER: {
    id: 'SEALER', name: 'Phong Ấn Sư', color: '#b07dff', needs: ['TORNADO', 'ELEM'],
    passive: 'Lốc Kiếm mang nguyên tố đang cầm (lửa cháy, băng chậm, sét choáng…)',
    skill: { name: 'Ngũ Hành Lốc', desc: '5 lốc xoáy lửa, băng, sét, nước, gió tỏa 5 hướng, cuốn và gây hiệu ứng', cooldown: 18 },
  },
};

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && (CLASS_IDS as readonly string[]).includes(v);
}

/** FORGE counts as maxed after this many picks; ELEM once the element reaches this level. */
export const FORGE_MAX_PICKS = 2;
export const ELEMENT_CLASS_LEVEL = 3;

/**
 * Classes whose two requirements are met. Cards need PERK_MAX; ELEM needs element level
 * ELEMENT_CLASS_LEVEL, FORGE FORGE_MAX_PICKS picks; GEM_x a weapon in the bag with that gem.
 */
export function classesReady(perks: Partial<Record<PerkId, number>>, elementLevel: number, perkMax: number, gems: readonly string[] = []): ClassId[] {
  const maxed = (id: ClassNeed): boolean =>
    id.startsWith('GEM_') ? gems.includes(id.slice(4))
      : id === 'ELEM' ? elementLevel >= ELEMENT_CLASS_LEVEL
        : id === 'FORGE' ? (perks.FORGE ?? 0) >= FORGE_MAX_PICKS
          : (perks[id as PerkId] ?? 0) >= perkMax;
  return CLASS_IDS.filter((c) => CLASSES[c].needs.every(maxed));
}

/** One requirement's progress toward a class (for the card-pick preview). */
export interface NeedProgress {
  need: ClassNeed;
  have: number;
  max: number;
  done: boolean;
}

/**
 * Chọn thẻ → hướng lớp nào: the classes card `pick` leads toward, with each requirement's progress
 * as it would be after taking it, closest first (fewest steps left). Classes it does not feed are left out.
 */
export function classPaths(
  pick: PerkId, perks: Partial<Record<PerkId, number>>, elementLevel: number, perkMax: number, gems: readonly string[] = [],
): Array<{ id: ClassId; needs: NeedProgress[]; left: number }> {
  const progress = (n: ClassNeed): NeedProgress => {
    if (n.startsWith('GEM_')) {
      const done = gems.includes(n.slice(4));
      return { need: n, have: done ? 1 : 0, max: 1, done };
    }
    const bump = n === pick ? 1 : 0;
    const have = n === 'ELEM' ? elementLevel + bump : (perks[n as PerkId] ?? 0) + bump;
    const max = n === 'ELEM' ? ELEMENT_CLASS_LEVEL : n === 'FORGE' ? FORGE_MAX_PICKS : perkMax;
    return { need: n, have: Math.min(have, max), max, done: have >= max };
  };
  return CLASS_IDS.filter((c) => (CLASSES[c].needs as readonly string[]).includes(pick))
    .map((id) => {
      const needs = CLASSES[id].needs.map(progress);
      return { id, needs, left: needs.reduce((s, p) => s + (p.max - p.have), 0) };
    })
    .sort((a, b) => a.left - b.left);
}
