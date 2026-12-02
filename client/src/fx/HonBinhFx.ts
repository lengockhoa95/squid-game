import * as THREE from 'three';
import { HON_BINH_FX, HON_BINH_KINDS } from '@sp/shared';
import type { ElementEffect } from '@sp/shared/schema';
import type { MaterialLibrary } from '../core/MaterialLibrary.ts';
import type { Particles } from './Particles.ts';
import { MonsterModel, loadMonsters } from '../minigames/Castle/monsters.ts';

/** Ghost colours per boss (Cự Nhân, Minotaur, Hỏa Long, Nhện Chúa, Lang Vương, Hắc Ám Pháp Vương). */
const COLORS = [0xffd27a, 0xff8a4a, 0xff5a1f, 0xb07dff, 0x9fe8ff, 0x8a3aff, 0xc49bff];
/** Ghosts are drawn at this share of the boss's size. */
const SCALE = [0.45, 0.6, 0.45, 0.7, 0.7, 0.65];

/**
 * Hồn Binh: the boss's ghost appears beside the player who called it — glowing, see-through, in the
 * boss's colour — does its move (the server's flashes draw the effect itself) and fades.
 */
export class HonBinhFx {
  private readonly fx: Particles;
  private readonly materials: MaterialLibrary;

  constructor(fx: Particles, materials: MaterialLibrary) {
    this.fx = fx;
    this.materials = materials;
    void loadMonsters();
  }

  handles(kind: string): boolean {
    return kind === 'HON_BINH';
  }

  burst(e: ElementEffect): void {
    const i = Math.round(e.y2);
    const kind = HON_BINH_KINDS[i];
    if (!kind) return;
    const color = COLORS[i] ?? 0xffffff;
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35), emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0, depthWrite: false });
    const model = new MonsterModel(kind, mat, this.materials);
    model.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = mat;
      m.castShadow = false;
    });
    const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
    const holder = new THREE.Group();
    holder.add(model.root);
    model.root.scale.multiplyScalar(SCALE[i] ?? 0.5);
    // Beside and a little behind the caller (the dragon flies above), facing the aim.
    const side = 2.2;
    holder.position.set(e.x - Math.cos(yaw) * side - Math.sin(yaw) * 1, (e.y1 || 0) + (kind === 'DRAGON' ? 3 : 0), e.z + Math.sin(yaw) * side - Math.cos(yaw) * 1);
    holder.rotation.y = yaw;
    model.play(kind === 'DRAGON' ? 'breath' : 'attack');
    const life = HON_BINH_FX.seconds + 0.4;
    const fx = this.fx;
    fx.sprite({ tex: 'magic_01', color, pos: { x: holder.position.x, y: holder.position.y + 1.5, z: holder.position.z }, life: 0.6, size: 1, size1: 5, spin: 3 });
    fx.custom(holder, life, (f, dt) => {
      model.update(dt);
      // Fade in fast, hold, fade out.
      mat.opacity = 0.7 * Math.min(1, f * 6) * (f > 0.75 ? (1 - f) / 0.25 : 1);
      holder.position.y += dt * 0.3;
      if (Math.random() < dt * 20) {
        fx.sprite({ tex: 'star_01', color, pos: { x: holder.position.x + (Math.random() - 0.5) * 2, y: holder.position.y + Math.random() * 3, z: holder.position.z + (Math.random() - 0.5) * 2 }, vel: { x: 0, y: 1, z: 0 }, life: 0.5, size: 0.4, size1: 0.05 });
      }
    }, () => {
      model.dispose();
      mat.dispose();
    });
  }
}
