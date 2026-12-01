import * as THREE from 'three';
import { createWeaponModel } from '../../player/characters.ts';
import { fxTexture } from '../../fx/Particles.ts';

/** Glow colour of the flying sword by level (Phi Kiếm, Ngự Kiếm, Thiên Kiếm). */
const LEVEL_GLOW = [0x9fd8ff, 0xffd23f, 0xc77dff];

/**
 * Thú cưỡi Phi Kiếm: a giant katana lying flat under the rider's feet (ngự kiếm phi hành), glowing
 * with a soft trail. Same small interface as a monster model (root / play / update / dispose).
 */
export class SwordMount {
  readonly root = new THREE.Group();
  private readonly mats: THREE.Material[] = [];
  private readonly blade = new THREE.Group();
  private time = 0;

  constructor(level: number, model = 'obj:LongSword') {
    const glow = LEVEL_GLOW[Math.max(0, Math.min(2, level - 1))]!;
    const sword = createWeaponModel(model);
    if (sword) {
      sword.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mt) => {
          const c = mt.clone() as THREE.MeshLambertMaterial;
          if (c.emissive) c.emissive.setHex(glow).multiplyScalar(0.25 + level * 0.12);
          this.mats.push(c);
          return c;
        });
        m.material = Array.isArray(m.material) ? mats : mats[0]!;
      });
      // Katana stands along +y from the grip: lay it flat, point forward, about 3.2 m long.
      // Widened and thickened so there is room to stand on the flat of the blade.
      // A long straight blade, a bit broadened, flat side up; about 3.4 m long, grip behind the feet.
      const box = new THREE.Box3().setFromObject(sword);
      const len = Math.max(0.01, box.max.y - box.min.y);
      const k = 3.4 / len;
      sword.scale.set(k * 2.2, k, k * 1.6);
      sword.rotation.x = Math.PI / 2;
      sword.position.z = -1.3;
      this.blade.add(sword);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    this.mats.push(halo.material);
    halo.scale.set(4.6, 1.6, 1);
    halo.position.set(0, -0.05, 0.2);
    this.blade.add(halo);
    this.root.add(this.blade);
  }

  play(_anim: string): void {
    // A blade has no animations.
  }

  update(dt: number): void {
    this.time += dt;
    this.blade.position.y = Math.sin(this.time * 2.2) * 0.05;
    this.blade.rotation.z = Math.sin(this.time * 1.3) * 0.04;
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    this.root.removeFromParent();
  }
}
