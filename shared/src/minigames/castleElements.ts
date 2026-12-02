import { ELEMENT_IDS, type ElementId } from '../elements/elements.ts';

/**
 * Nguyên tố in Thủ Thành: their own names, roles, cooldowns and 5 levels (the other games keep the
 * plain element names / effects in elements.ts). See docs/superpowers/specs/2026-12-02-castle-elements-rework-design.md.
 */
export type ElementRole = 'DAMAGE' | 'CONTROL' | 'SUPPORT' | 'MOBILITY';

export const ELEMENT_ROLE_NAMES: Readonly<Record<ElementRole, string>> = {
  DAMAGE: 'Sát thương',
  CONTROL: 'Khống chế',
  SUPPORT: 'Hỗ trợ',
  MOBILITY: 'Cơ động',
};

export const ELEMENT_ROLE_COLORS: Readonly<Record<ElementRole, string>> = {
  DAMAGE: '#ff6a3d',
  CONTROL: '#7bc8ff',
  SUPPORT: '#7bffb0',
  MOBILITY: '#c49bff',
};

export interface CastleElementInfo {
  id: ElementId;
  name: string;
  role: ElementRole;
  /** How it is aimed (for the tooltip). */
  aim: string;
  cooldown: number;
  color: string;
  /** One sentence: what it does. */
  blurb: string;
  /** Level 1..5. */
  tiers: readonly [string, string, string, string, string];
  /** The level-5 awakening (shown over the caster's head when used). */
  ult: string;
  /** How bosses take it. */
  boss: string;
}

export const CASTLE_ELEMENTS: Readonly<Record<ElementId, CastleElementInfo>> = {
  EARTH: {
    id: 'EARTH', name: 'Bàn Thạch', role: 'CONTROL', aim: 'Ngắm điểm', cooldown: 6, color: '#c9a27e',
    blurb: 'Cột đá trồi lên hất tung quái và chặn đường.',
    tiers: ['Cột đá: sát thương, hất tung, chặn đường 4s', 'Tường 3 cột ngang hướng ngắm', 'Cột vỡ: đá vụn văng ra, choáng', 'Đất nứt quanh cột: quái chậm & mất máu', 'ĐỊA LONG THỨC TỈNH: rồng đất xé đường 15m, vòng gai 6m'],
    ult: 'Địa Long Thức Tỉnh', boss: 'Boss không bị hất, chỉ nhận sát thương và choáng ngắn',
  },
  FIRE: {
    id: 'FIRE', name: 'Liệt Hỏa', role: 'DAMAGE', aim: 'Theo hướng ngắm', cooldown: 7, color: '#ff7a2f',
    blurb: 'Phun lửa hình nón, quái cháy và lửa lan sang quái bên cạnh.',
    tiers: ['Phun lửa hình nón 6m trong 2s, quái cháy', 'Lửa lan sang quái đứng sát', 'Nón 8m, lửa cháy mạnh dần', 'Cột nham thạch phun trào trong vùng lửa', 'HỎA SƠN PHUN TRÀO: núi lửa 6s bắn cột nham thạch'],
    ult: 'Hỏa Sơn Phun Trào', boss: 'Boss cháy như quái thường',
  },
  WATER: {
    id: 'WATER', name: 'Huyền Thủy', role: 'SUPPORT', aim: 'Ngắm điểm', cooldown: 7, color: '#3a9fff',
    blurb: 'Vũng nước làm chậm quái, hồi máu đồng đội, bậc cao nhốt quái.',
    tiers: ['Vũng nước làm quái chậm 40%', 'Vũng to hơn, đồng đội trong vũng hồi máu', 'Bong bóng nhốt con quái mạnh nhất 2.5s', 'Vũng hóa băng, đóng băng quái', 'THỦY NGỤC: hút gom quái vào nhà tù nước 4s'],
    ult: 'Thủy Ngục', boss: 'Boss không bị nhốt, chỉ bị chậm',
  },
  THUNDER: {
    id: 'THUNDER', name: 'Cuồng Lôi', role: 'DAMAGE', aim: 'Ngắm điểm', cooldown: 6, color: '#fff27a',
    blurb: 'Sét đánh tại con trỏ, nảy chuỗi và làm choáng.',
    tiers: ['Sét đánh quanh con trỏ, choáng 1s', 'Sét nảy sang 3 quái', 'Để lại vùng điện 4s', 'Quái tích điện: đòn đánh trúng phóng tia sang quái gần', 'THIÊN LÔI GIÁNG THẾ: mây giông theo người 5s'],
    ult: 'Thiên Lôi Giáng Thế', boss: 'Boss choáng ngắn hơn',
  },
  WIND: {
    id: 'WIND', name: 'Thiên Phong', role: 'CONTROL', aim: 'Theo hướng ngắm', cooldown: 6, color: '#bfefff',
    blurb: 'Gió đẩy lùi quái, lốc xoáy gom quái lại cho đồng đội.',
    tiers: ['Luồng gió hình nón đẩy lùi quái', 'Đẩy xa hơn + choáng 1s', 'Lốc xoáy bay theo hướng, hút quái', 'Lốc nổ tung cuối đường, hất quái gom được', 'BÃO TÁP: siêu bão cuốn quái theo hướng ngắm'],
    ult: 'Bão Táp', boss: 'Boss không bị đẩy hay hút',
  },
  DARK: {
    id: 'DARK', name: 'U Minh', role: 'CONTROL', aim: 'Ngắm điểm', cooldown: 8, color: '#8a5aff',
    blurb: 'Mây đen làm quái lạc đường và yếu đi.',
    tiers: ['Mây đen: quái lạc đường 3s', 'Quái lạc cắn lẫn nhau', 'Quái trong mây nhận thêm 25% sát thương', 'Mây ở lại 4s', 'HẮC DẠ: mây khổng lồ, quái chết hóa bóng ma đánh giúp'],
    ult: 'Hắc Dạ', boss: 'Boss lạc đường ngắn hơn',
  },
  SWAP: {
    id: 'SWAP', name: 'Càn Khôn', role: 'SUPPORT', aim: 'Ngắm điểm', cooldown: 9, color: '#d27dff',
    blurb: 'Đẩy quái về hang để cứu cổng thành.',
    tiers: ['Đẩy 1 quái về hang', 'Đẩy 3 quái về hang', 'Quái về hang bị choáng 1.5s', 'Cổng hút 4s: quái bước vào bị gửi về hang', 'ĐẢO NGƯỢC THỜI KHÔNG: quái 10m về hang, cổng gần nhất hồi máu'],
    ult: 'Đảo Ngược Thời Không', boss: 'Boss không bị đẩy, chỉ choáng',
  },
  CLONE: {
    id: 'CLONE', name: 'Huyễn Ảnh', role: 'DAMAGE', aim: 'Bản thân', cooldown: 10, color: '#7bffb0',
    blurb: 'Bản sao cầm vũ khí của bạn cùng đánh quái.',
    tiers: ['1 bản sao 4s (40% sức mạnh)', '2 bản sao', 'Bản sao 6s (50%)', 'Bản sao dùng hiệu ứng thẻ', 'THIÊN ẢNH PHÂN THÂN: 4 bản sao (60%), nổ khi biến mất'],
    ult: 'Thiên Ảnh Phân Thân', boss: 'Bản sao đánh boss như thường',
  },
  BLINK: {
    id: 'BLINK', name: 'Hư Không', role: 'MOBILITY', aim: 'Ngắm điểm', cooldown: 6, color: '#9b7bff',
    blurb: 'Dịch chuyển tới quái gần con trỏ và chém chí mạng.',
    tiers: ['Dịch tới quái gần con trỏ, chém chí mạng', 'Sóng chấn nơi đáp xuống', '2 lượt dịch chuyển; khối kết giới nhốt quái nơi đáp xuống 3 giây', 'Vết nứt không gian dọc đường đi', 'THUẤN SÁT: chém xuyên 5 quái rồi trở về chỗ cũ'],
    ult: 'Thuấn Sát', boss: 'Chém boss như thường',
  },
};

/** Đá Chuyển Hóa: picking a different element costs this many levels. */
export const ELEMENT_SWAP_LEVEL_COST = 1;

/** Element damage grows with the wave so late waves still feel it. */
export function elementScale(wave: number): number {
  return 1 + 0.15 * Math.max(0, wave - 1);
}

/** Kháng khống chế (element crowd control only): more than `max` s within `window` s → immune `immune` s. */
export const ELEMENT_CC = { window: 6, max: 3, immune: 2, bossMul: 0.35 } as const;

/** Index + 1 of an element (0 = none) — how effects carry the element in a number field. */
export function elementCode(id: string): number {
  return (ELEMENT_IDS as readonly string[]).indexOf(id) + 1;
}

export function elementFromCode(code: number): ElementId | null {
  return ELEMENT_IDS[Math.round(code) - 1] ?? null;
}
