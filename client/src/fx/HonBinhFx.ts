import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';

/** Hồn Binh: the soul's colour per boss (Cự Nhân, Minotaur, Hỏa Long, Nhện Chúa, Lang Vương, Hắc Ám Pháp Vương, Thiên Kiếp Sứ). */
const COLORS = [0xffd27a, 0xff8a4a, 0xff5a1f, 0xb07dff, 0x9fe8ff, 0x8a3aff, 0xc49bff];

/**
 * Hồn Binh: the soul itself is an ally the server walks beside you (drawn by MountFx, like the spirit
 * wolf). This is only the flash when it does its charged move: a magic circle under you.
 */
export class HonBinhFx {
  private readonly fx: Particles;

  constructor(fx: Particles) {
    this.fx = fx;
  }

  handles(kind: string): boolean {
    return kind === 'HON_BINH';
  }

  burst(e: ElementEffect): void {
    const color = COLORS[Math.round(e.y2)] ?? 0xffffff;
    this.fx.decal('magic_01', color, { x: e.x, y: (e.y1 || 0) + 0.08, z: e.z }, 0, 0, 1.5, 6, 0.7, true, 0.7);
  }
}
