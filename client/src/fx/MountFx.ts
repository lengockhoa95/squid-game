import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';
import { HON_BINH_KINDS } from '@sp/shared';
import type { MaterialLibrary } from '../core/MaterialLibrary.ts';
import { MonsterModel, loadMonsters } from '../minigames/Castle/monsters.ts';

/** Đồ boss allies and the monster model each one uses. */
const ALLY_MODEL: Partial<Record<string, 'WOLF' | 'SPIDERLING' | 'SKELETON'>> = { ALLY_WOLF: 'WOLF', ALLY_SPIDER: 'SPIDERLING', ALLY_SKELETON: 'SKELETON' };
const ONE_SHOT = new Set(['HOWL', 'CHARGE', 'BULL_STOMP', 'FEATHER', 'MOUNT_FIRE']);
/** Hồn Binh: the soul's colour per boss (Cự Nhân, Minotaur, Hỏa Long, Nhện Chúa, Lang Vương, Hắc Ám Pháp Vương, Thiên Kiếp Sứ). */
const SOUL_COLORS = [0xffd27a, 0xff8a4a, 0xff5a1f, 0xb07dff, 0x9fe8ff, 0x8a3aff, 0xc49bff];
const SOUL_DRAGON = 2;

/**
 * Chiêu thú visuals: the wolf's howl and its spirit wolves, the horse's charge, the bull's stomp,
 * the eagle's feathers, the dragon's fire breath.
 */
export class MountFx {
  private readonly fx: Particles;
  private readonly w: WeaponFx;
  private readonly ghostMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  /** Đồ boss allies: spiderlings (green), raised skeletons (violet). */
  private readonly allyMats: Record<string, THREE.MeshBasicMaterial> = {
    ALLY_SPIDER: new THREE.MeshBasicMaterial({ color: 0xb0ff6a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
    ALLY_SKELETON: new THREE.MeshBasicMaterial({ color: 0xc08aff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
  private readonly spirits = new Map<THREE.Object3D, MonsterModel>();
  /** Hồn Binh souls: their own see-through material and which boss they are. */
  private readonly souls = new Map<THREE.Object3D, { mat: THREE.MeshLambertMaterial; index: number; age: number }>();
  /** Needed to dress some of the boss models (set by the effects view). */
  materials: MaterialLibrary | null = null;
  /** Whose screen this is (your own soul is fainter, you look through it). */
  localId = '';

  constructor(fx: Particles, weapons: WeaponFx) {
    this.fx = fx;
    this.w = weapons;
  }

  handles(kind: string): boolean {
    return kind === 'SPIRIT_WOLF' || kind === 'ALLY_SOUL' || kind in ALLY_MODEL || ONE_SHOT.has(kind);
  }

  /** Sói ma: a see-through glowing wolf. */
  create(e: ElementEffect): THREE.Object3D | null {
    if (ONE_SHOT.has(e.kind)) return new THREE.Group();
    if (e.kind === 'ALLY_SOUL') return this.createSoul(e);
    const ally = ALLY_MODEL[e.kind];
    if (e.kind !== 'SPIRIT_WOLF' && !ally) return null;
    void loadMonsters();
    const mat = this.allyMats[e.kind] ?? this.ghostMat;
    const model = new MonsterModel(ally ?? 'WOLF', mat);
    model.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = mat;
        mesh.castShadow = false;
      }
    });
    model.root.scale.multiplyScalar(e.y2 >= 3 ? 1.15 : 1);
    model.play('move');
    this.spirits.set(model.root, model);
    this.fx.sprite({ tex: 'magic_01', color: 0x9fe8ff, pos: { x: e.x, y: 0.6, z: e.z }, life: 0.5, size: 2.5, size1: 0.4, spin: 4 });
    return model.root;
  }

  animate(o: THREE.Object3D, e: ElementEffect, _age: number, f: number, dt: number): boolean {
    if (ONE_SHOT.has(e.kind)) return true;
    if (e.kind === 'ALLY_SOUL') return this.animateSoul(o, e, dt);
    if (e.kind !== 'SPIRIT_WOLF' && !ALLY_MODEL[e.kind]) return false;
    const model = this.spirits.get(o);
    if (!model) return true;
    const moved = Math.hypot(o.position.x - e.x, o.position.z - e.z);
    o.position.set(o.position.x + (e.x - o.position.x) * Math.min(1, dt * 12), e.y, o.position.z + (e.z - o.position.z) * Math.min(1, dt * 12));
    let d = e.yaw - o.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    o.rotation.y += d * Math.min(1, dt * 10);
    if (ALLY_MODEL[e.kind]) model.play(e.y1 >= 1 ? 'attack' : moved > 0.02 ? 'move' : 'idle');
    model.update(dt * (moved > 0.02 ? 2 : 1));
    if (f > 0.85) o.scale.setScalar(Math.max(0.01, (1 - f) / 0.15) * (e.y2 >= 3 ? 1.15 : 1));
    if (Math.random() < dt * 10) this.fx.sprite({ tex: 'star_01', color: 0x9fe8ff, pos: { x: o.position.x, y: 0.5 + Math.random() * 0.5, z: o.position.z }, vel: { x: 0, y: 0.8, z: 0 }, life: 0.5, size: 0.3, size1: 0.05 });
    return true;
  }

  /** Hồn Binh: the soul of a boss weapon, walking beside its owner (the server moves it, like the spirit wolf). */
  private createSoul(e: ElementEffect): THREE.Object3D | null {
    const index = Math.max(0, Math.round(e.z2));
    const kind = HON_BINH_KINDS[index];
    if (!kind) return null;
    void loadMonsters();
    const color = SOUL_COLORS[index] ?? 0xffffff;
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35), emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0, depthWrite: false });
    const model = new MonsterModel(kind, mat, this.materials ?? undefined);
    model.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = mat;
        mesh.castShadow = false;
      }
    });
    model.play('idle');
    model.root.scale.setScalar(Math.max(0.05, (e.x2 || 0.3) * 0.6)); // grows into its size
    this.spirits.set(model.root, model);
    this.souls.set(model.root, { mat, index, age: 0 });
    this.fx.sprite({ tex: 'magic_01', color, pos: { x: e.x, y: 1, z: e.z }, life: 0.6, size: 1, size1: 5, spin: 3 });
    return model.root;
  }

  private animateSoul(o: THREE.Object3D, e: ElementEffect, dt: number): boolean {
    const model = this.spirits.get(o);
    const soul = this.souls.get(o);
    if (!model || !soul) return true;
    soul.age += dt;
    const size = Math.max(0.05, e.x2 || 0.3);
    o.scale.setScalar(o.scale.x + (size - o.scale.x) * Math.min(1, dt * 3));
    const moved = Math.hypot(o.position.x - e.x, o.position.z - e.z);
    const lift = (soul.index === SOUL_DRAGON ? 2 + 4 * size : 0) + Math.sin(soul.age * 1.6) * 0.1; // (the dragon hovers)
    const k = Math.min(1, dt * 8);
    o.position.set(o.position.x + (e.x - o.position.x) * k, e.y + lift, o.position.z + (e.z - o.position.z) * k);
    let d = e.yaw - o.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    o.rotation.y += d * Math.min(1, dt * 8);
    model.play(e.y1 >= 1 ? (soul.index === SOUL_DRAGON ? 'breath' : 'attack') : moved > 0.03 ? 'move' : 'idle');
    model.update(dt * (moved > 0.03 ? 1.5 : 1));
    soul.mat.opacity = (e.owner === this.localId ? 0.28 : 0.5) + (e.y1 >= 1 ? 0.25 : 0) + Math.sin(soul.age * 2.2) * 0.04;
    if (Math.random() < dt * 8 * (0.4 + size)) {
      const r = 1.5 * size + 0.5;
      this.fx.sprite({ tex: 'star_01', color: SOUL_COLORS[soul.index] ?? 0xffffff, pos: { x: o.position.x + (Math.random() - 0.5) * 2 * r, y: o.position.y + Math.random() * 3 * size, z: o.position.z + (Math.random() - 0.5) * 2 * r }, vel: { x: 0, y: 1.5, z: 0 }, life: 0.7, size: 0.3, size1: 0.05 });
    }
    return true;
  }

  /** The drawn object is gone (effect ended). */
  release(o: THREE.Object3D): void {
    const soul = this.souls.get(o);
    if (soul) {
      soul.mat.dispose();
      this.souls.delete(o);
    }
    const model = this.spirits.get(o);
    if (!model) return;
    model.dispose(); // its own material copies; the shared ghost material stays
    this.spirits.delete(o);
  }

  burst(e: ElementEffect, localId: string): void {
    const fx = this.fx;
    const local = e.owner === localId;
    switch (e.kind) {
      case 'HOWL': {
        // Tru Trăng: rings of moonlight spreading out, a big moon flash over the rider.
        const r = e.y2 || 7;
        const y = (e.y1 || 0) + 0.1;
        for (let k = 0; k < 3; k++) fx.decal('circle_01', 0x9fe8ff, { x: e.x, y, z: e.z }, 0, 0, 0.5 + k, r * 2.2, 0.5 + k * 0.15, true, 0.8 - k * 0.2);
        fx.sprite({ tex: 'light_01', color: 0xdff6ff, pos: { x: e.x, y: (e.y1 || 0) + 2.5, z: e.z }, life: 0.6, size: 3, size1: 6, opacity: 0.8 });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          fx.sprite({ tex: 'twirl_01', color: 0x9fe8ff, pos: { x: e.x, y: (e.y1 || 0) + 1, z: e.z }, vel: { x: Math.sin(a) * r * 1.6, y: 0.4, z: Math.cos(a) * r * 1.6 }, life: 0.55, size: 0.8, size1: 1.6, spin: 5, opacity: 0.7 });
        }
        if (local) shake(0.15);
        break;
      }
      case 'CHARGE': {
        // Xung Phong: a golden spear-shaped rush along the lane, dust behind.
        const lvl = e.y2 || 1;
        const color = lvl >= 3 ? 0xffd23f : lvl >= 2 ? 0xdfe8ff : 0xffc890;
        const y = (e.y1 || 0) + 1;
        const a = new THREE.Vector3(e.x, y, e.z);
        const b = new THREE.Vector3(e.x2, y, e.z2);
        this.w.ribbon(a, b, color, 1.6, 0.4, 1, 'spike');
        this.w.ribbon(a, b, 0xffffff, 0.5, 0.3, 1, 'spike');
        for (let k = 0; k < 8; k++) {
          const p = a.clone().lerp(b, k / 8);
          fx.smoke({ x: p.x, y: (e.y1 || 0) + 0.3, z: p.z }, 0.8, 1);
        }
        fx.sprite({ tex: 'light_01', color, pos: b, life: 0.3, size: 3, size1: 0.5 });
        if (local) shake(0.2);
        break;
      }
      case 'BULL_STOMP': {
        const r = e.y2 || 5;
        const c = { x: e.x, y: (e.y1 || 0) + 0.08, z: e.z };
        fx.decal('circle_01', 0xff8a3f, c, 0, 0, 0.5, r * 2.2, 0.45, true, 0.9);
        fx.decal('scorch_01', 0x2a1a10, c, Math.random() * 6, 0, r * 0.8, r * 1.2, 1.6, false, 0.6);
        this.w.groundHit({ x: e.x, y: c.y, z: e.z }, r * 0.6);
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          fx.sprite({ tex: 'smoke_01', color: 0x9a7a5a, pos: { x: e.x + Math.sin(a) * r * 0.4, y: c.y + 0.3, z: e.z + Math.cos(a) * r * 0.4 }, vel: { x: Math.sin(a) * r * 1.5, y: 1.2, z: Math.cos(a) * r * 1.5 }, life: 0.7, size: 1, size1: 2.2, additive: false, opacity: 0.7, spin: 2 });
        }
        shake(local ? 0.4 : 0.12);
        break;
      }
      case 'FEATHER': {
        // A sharp feather flying to its target.
        const from = new THREE.Vector3(e.x, e.y1 || 1, e.z);
        const to = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        this.w.tracer(from, to, 0xffe0b0, 40, 1.4, 0.12, () => fx.sparks(to, 0xfff0d0, 4, 3));
        break;
      }
      case 'MOUNT_FIRE': {
        // Hỏa Tức: a cone of flame (blue at level 3).
        const blue = (e.y2 || 1) >= 3;
        const y = e.y1 || 1;
        const dx = e.x2 - e.x;
        const dz = e.z2 - e.z;
        for (let k = 0; k < 36; k++) {
          const spread = (Math.random() - 0.5) * 1.1;
          const c = Math.cos(spread);
          const s = Math.sin(spread);
          const vx = (dx * c - dz * s) * (1.6 + Math.random() * 0.6);
          const vz = (dx * s + dz * c) * (1.6 + Math.random() * 0.6);
          fx.sprite({
            tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01',
            color: blue ? (Math.random() < 0.5 ? 0x3fa0ff : 0xbfe8ff) : Math.random() < 0.5 ? 0xff7a2f : 0xffc23f,
            pos: { x: e.x, y, z: e.z },
            vel: { x: vx, y: -y * 1.2 + Math.random(), z: vz },
            life: 0.55,
            size: 0.6,
            size1: 2.6,
            spin: 3,
          });
        }
        if (local) shake(0.15);
        break;
      }
    }
  }

  dispose(): void {
    for (const o of [...this.spirits.keys()]) this.release(o);
    this.ghostMat.dispose();
    for (const m of Object.values(this.allyMats)) m.dispose();
  }
}
