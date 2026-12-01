import * as THREE from 'three';
import { MAP, sidePoint } from '@sp/shared';
import type { Particles } from '../../fx/Particles.ts';
import { shake } from '../../core/CameraManager.ts';

const BAR_W = 4.2;
const BAR_H = 0.5;
const BAR_Y = 5.4;

interface GateLook {
  x: number;
  z: number;
  bg: THREE.Sprite;
  fill: THREE.Sprite;
  fillMat: THREE.SpriteMaterial;
  last: number;
  puffAt: number;
  smokeAt: number;
  rubble: THREE.Group | null;
}

/**
 * Cổng: a health bar floating over each gate (green → yellow → red), dust when it is hit, smoke
 * when damaged, fire when nearly gone — and when it breaks, a burst of stone, a shake and a pile of
 * rubble that smokes until the gate is repaired.
 */
export class GateFx {
  private readonly fx: Particles;
  private readonly root = new THREE.Group();
  private readonly gates: GateLook[] = [];
  private readonly bgMat = new THREE.SpriteMaterial({ color: 0x14121c, transparent: true, opacity: 0.75, depthWrite: false });
  private readonly rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  private readonly rockMat = new THREE.MeshLambertMaterial({ color: 0x8a7a66 });
  private readonly tmp = new THREE.Color();

  constructor(fx: Particles, parent: THREE.Object3D) {
    this.fx = fx;
    parent.add(this.root);
    for (let i = 0; i < 4; i++) {
      const p = sidePoint(i, (MAP.wallIn + MAP.wallOut) / 2, 0);
      const bg = new THREE.Sprite(this.bgMat);
      bg.scale.set(BAR_W + 0.12, BAR_H + 0.12, 1);
      bg.position.set(p.x, BAR_Y, p.z);
      const fillMat = new THREE.SpriteMaterial({ color: 0x5bea7a, depthWrite: false, transparent: true });
      const fill = new THREE.Sprite(fillMat);
      fill.position.copy(bg.position);
      fill.renderOrder = 1;
      this.root.add(bg, fill);
      this.gates.push({ x: p.x, z: p.z, bg, fill, fillMat, last: 1, puffAt: 0, smokeAt: 0, rubble: null });
    }
  }

  update(dt: number, ratios: readonly number[], time: number): void {
    this.gates.forEach((g, i) => {
      const r = Math.max(0, Math.min(1, ratios[i] ?? 1));
      // The bar: a left-anchored fill (sprite centre shifted so its left edge stays put).
      g.fill.visible = r > 0.001;
      g.fill.scale.set(BAR_W * Math.max(r, 0.001), BAR_H, 1);
      g.fill.center.set(0.5 / Math.max(r, 0.001), 0.5);
      this.tmp.setHex(r > 0.6 ? 0x5bea7a : r > 0.3 ? 0xffd23f : 0xff4a3a);
      g.fillMat.color.copy(this.tmp);
      g.bg.material.opacity = r <= 0 ? 0.35 : 0.75;
      const base = { x: g.x, y: 1.5, z: g.z };
      // Hit: a puff of stone dust.
      if (r < g.last - 0.002 && time >= g.puffAt && r > 0) {
        g.puffAt = time + 0.25;
        this.fx.sprite({ tex: 'smoke_01', color: 0xb8a890, pos: { x: g.x + (Math.random() - 0.5) * 2, y: 1 + Math.random() * 2, z: g.z + (Math.random() - 0.5) * 2 }, vel: { x: 0, y: 0.8, z: 0 }, life: 0.6, size: 0.6, size1: 1.5, additive: false, opacity: 0.6 });
      }
      // Damaged: smoke (below 66%), flames (below 33%).
      if (r > 0 && r < 0.66 && time >= g.smokeAt) {
        g.smokeAt = time + (r < 0.33 ? 0.12 : 0.3);
        this.fx.sprite({ tex: 'smoke_01', color: 0x4a4440, pos: { x: g.x + (Math.random() - 0.5) * 2.4, y: 2.5 + Math.random() * 1.5, z: g.z + (Math.random() - 0.5) * 2.4 }, vel: { x: 0, y: 1.6, z: 0 }, life: 1.4, size: 0.8, size1: 2.4, additive: false, opacity: 0.55, spin: 1 });
        if (r < 0.33) this.fx.sprite({ tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: 0xff7a2f, pos: { x: g.x + (Math.random() - 0.5) * 2.4, y: 1 + Math.random() * 2.5, z: g.z + (Math.random() - 0.5) * 2.4 }, vel: { x: 0, y: 1.4, z: 0 }, life: 0.6, size: 0.9, size1: 0.2, spin: 3 });
      }
      // Broken just now: a burst of stone and dust, a shake, a rubble pile.
      if (g.last > 0 && r <= 0) {
        for (let k = 0; k < 18; k++) {
          const a = Math.random() * Math.PI * 2;
          this.fx.sprite({ tex: 'smoke_01', color: 0x9a8a76, pos: base, vel: { x: Math.cos(a) * 5, y: 1 + Math.random() * 3, z: Math.sin(a) * 5 }, life: 1.1, size: 1.2, size1: 3, additive: false, opacity: 0.7, spin: 2 });
        }
        this.fx.sparks({ x: g.x, y: 2, z: g.z }, 0xffc890, 16, 7);
        this.fx.decal('circle_01', 0xff5a3a, { x: g.x, y: 0.1, z: g.z }, 0, 0, 1, 9, 0.6, true, 0.8);
        shake(0.45);
        g.rubble = this.pile(g.x, g.z);
      }
      // Rubble smokes while the gate is down; repaired: the pile goes.
      if (r <= 0 && time >= g.smokeAt) {
        g.smokeAt = time + 0.4;
        this.fx.sprite({ tex: 'smoke_01', color: 0x5a5450, pos: { x: g.x + (Math.random() - 0.5) * 2, y: 0.6, z: g.z + (Math.random() - 0.5) * 2 }, vel: { x: 0, y: 1.2, z: 0 }, life: 1.8, size: 1, size1: 3, additive: false, opacity: 0.5, spin: 1 });
      }
      if (r > 0 && g.rubble) {
        g.rubble.removeFromParent();
        g.rubble = null;
      }
      g.last = r;
    });
    void dt;
  }

  private pile(x: number, z: number): THREE.Group {
    const g = new THREE.Group();
    for (let k = 0; k < 9; k++) {
      const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
      rock.position.set(x + (Math.random() - 0.5) * 3, 0.2 + Math.random() * 0.3, z + (Math.random() - 0.5) * 3);
      rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      rock.scale.setScalar(0.6 + Math.random() * 0.8);
      g.add(rock);
    }
    this.root.add(g);
    return g;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.bgMat.dispose();
    for (const g of this.gates) g.fillMat.dispose();
    this.rockGeo.dispose();
    this.rockMat.dispose();
  }
}
