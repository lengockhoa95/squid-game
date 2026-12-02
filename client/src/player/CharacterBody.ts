import type * as THREE from 'three';

/** 'ride': sitting on a mount (Thủ Thành). */
export type Pose = 'normal' | 'fallen' | 'cheer' | 'ride';

/**
 * A character's visual body: position/rotation live on `group`; the body animates itself from
 * speed/grounded/pose and carries the cosmetic extras (element tattoo, awakening aura).
 * Implemented by the procedural PlayerModel (fallback) and the Kenney glTF characters.
 */
export interface CharacterBody {
  readonly group: THREE.Group;
  /** Head node, for attachments (e.g. the minotaur's horns). */
  readonly head: THREE.Object3D;
  /** Height for the name tag, in `group` space. */
  readonly tagHeight: number;
  animate(dt: number, horizontalSpeed: number, grounded: boolean): void;
  setPose(pose: Pose): void;
  /** Play a forward somersault (the mid-air jump). */
  flip(): void;
  /** Hold a weapon model in the right hand ('' = empty hands). */
  /** Weapon in hand ('' = none); `tier` 0–3 makes it glow in its rarity colour. */
  setWeapon(model: string, tier?: number): void;
  /** Giáp level (0–3) and Khiên ('' / 'R' / 'T'). */
  setGear?(armor: number, guard: string): void;
  /** Sped up (Bát Môn…): run like a ninja — leaning forward, both arms swept back. */
  setNinja?(on: boolean): void;
  /** Vua Vũ Khí: `n` (0–2) floating copies of `model` beside you (left first, then right). */
  setCopies?(n: number, model: string, tier: number): void;
  /** Vua Vũ Khí: the copy on `side` (−1 left, +1 right) strikes. */
  copyFire?(side: number): void;
  /** Phi Kiếm: sword `i` of the back fan flies out. */
  fanFire?(i: number): void;
  /** Vạn Tượng Thần Thủ: an orb of the ring behind the back was thrown. */
  orbFire?(): void;
  /** Vạn Tượng Thần Thủ: every orb of the ring flew up (to become the Thái Cực) for this long. */
  orbsAway?(seconds: number): void;
  /** Thần khí / Hồn Binh look behind the back for this weapon id. */
  setBackGear?(weapon: string, tier: number): void;
  /** Pháp Tướng tier: the golden seal under the feet. */
  setTierAura?(tier: number): void;
  /** One of this player's effects (flash kind): the back gear reacts. */
  backEvent?(kind: string): void;
  /** Vạn Tượng Thần Thủ: orbs / Thái Cực in this element's colour only (no element look). */
  setOrbElement?(element: string): void;
  /** Vạn Tượng Thần Thủ: the Thái Cực behind the orbs on / off. */
  setWheel?(on: boolean, opacity?: number): void;
  /** Bát Môn gates open, Hồn Binh ghost ready. */
  setBackState?(gates: number, honReady: boolean): void;
  /** Swing / shot animation speed (1 = normal; Pháp Tướng swings slower). */
  setAttackSpeed?(k: number): void;
  /** Thức Tỉnh: the class mark around the hands ('' = none). */
  setClassMark?(cls: string, state: { active: boolean; ready: boolean; hp: number; elementColor: number }): void;
  /** Play an attack (swing or shot). */
  attack(ranged: boolean): void;
  setElement(element: string): void;
  setAura(css: string): void;
  dispose(): void;
}

/** Somersault timing shared by every body. */
export const FLIP_SECONDS = 0.45;

/** Rotation (rad) for a flip that started `t` seconds ago: ease-out full turn, 0 when done. */
export function flipAngle(t: number): number {
  if (t < 0 || t >= FLIP_SECONDS) return 0;
  const f = t / FLIP_SECONDS;
  return (1 - (1 - f) * (1 - f)) * Math.PI * 2;
}
