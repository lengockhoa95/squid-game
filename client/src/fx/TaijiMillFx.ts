import * as THREE from 'three';
import { TAIJI_MILL } from '@sp/shared';
import type { ElementEffect } from '@sp/shared/schema';
import { fxTexture, type Particles } from './Particles.ts';
import { shake } from '../core/CameraManager.ts';
import { taijiTexture } from './taiji.ts';

const TAU = Math.PI * 2;
/** How high the Thái Cực hangs, and how long the orbs take to fly up and gather into it. */
const HIGH = 16;
const GATHER = 0.6;
const ORBS = 8;
/** The eight trigrams sit this far from the centre of the texture (in plane widths). */
const TRIGRAM_RING = 0.418;
const GOLD = 0xffd36a;
/** How fast the wheel turns (rad/s): slow enough to read the trigrams. */
const SPIN = 0.45;

/**
 * Vạn Tượng Thần Thủ (Truyền thuyết+): the orbs behind the back fly up and gather into one giant
 * Thái Cực lying flat in the sky over the aim, turning slowly; the eight trigrams light up one by one
 * as it comes down like a millstone — a wall of light shows nothing can leave — and it stays on the
 * ground a moment after landing (TAIJI_LAND is the impact).
 */
export class TaijiMillFx {
  private readonly fx: Particles;
  /** Where a character is drawn (the orbs leave from its back). */
  actorPos: (id: string) => THREE.Vector3 | null = () => null;

  constructor(fx: Particles) {
    this.fx = fx;
  }

  handles(kind: string): boolean {
    return kind === 'TAIJI_MILL' || kind === 'TAIJI_LAND';
  }

  burst(e: ElementEffect, localId: string, color: number): void {
    if (e.kind === 'TAIJI_LAND') this.land(e, e.owner === localId);
    else this.mill(e, color);
  }

  private land(e: ElementEffect, local: boolean): void {
    const fx = this.fx;
    const R = e.y2 || TAIJI_MILL.radius;
    const y = (this.actorPos(e.owner)?.y ?? 0) + 0.1;
    fx.decal('circle_01', GOLD, { x: e.x, y, z: e.z }, 0, 0, R * 0.4, R * 2.6, 0.5, true, 0.9);
    fx.decal('magic_01', 0xffffff, { x: e.x, y: y + 0.01, z: e.z }, Math.random() * 6, 0, R * 1.2, R * 2.2, 0.6, true, 0.7);
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * TAU;
      fx.sprite({ tex: 'smoke_01', color: 0xb8a888, pos: { x: e.x + Math.cos(a) * R * 0.8, y: y + 0.2, z: e.z + Math.sin(a) * R * 0.8 }, vel: { x: Math.cos(a) * 6, y: 1.5, z: Math.sin(a) * 6 }, life: 0.8, size: 1, size1: 3, additive: false, opacity: 0.55 });
    }
    fx.sparks({ x: e.x, y: y + 0.5, z: e.z }, GOLD, 30, 9);
    shake(local ? 0.6 : 0.2);
  }

  private mill(e: ElementEffect, color: number): void {
    const fx = this.fx;
    const R = e.y2 || TAIJI_MILL.radius;
    const fall = e.y1 || TAIJI_MILL.fall;
    const hold = TAIJI_MILL.hold;
    const owner = this.actorPos(e.owner);
    const floor = owner?.y ?? 0;
    const start = new THREE.Vector3(owner?.x ?? e.x2, floor + 1.2, owner?.z ?? e.z2);
    const apex = new THREE.Vector3(0, HIGH, 0); // (in the holder's space: centre of the circle, on the floor)
    const toApex = new THREE.Vector3(e.x - start.x, 0, e.z - start.z);
    const side = new THREE.Vector3(-toApex.z, 0, toApex.x).normalize();
    const holder = new THREE.Group();
    holder.position.set(e.x, floor, e.z);

    // The Thái Cực itself: the plain wheel and a bright copy over it that grows with the fall.
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const baseMat = new THREE.MeshBasicMaterial({ map: taijiTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const glowMat = new THREE.MeshBasicMaterial({ map: taijiTexture(), color: 0xffe9a0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const wheel = new THREE.Mesh(geo, baseMat);
    const glow = new THREE.Mesh(geo, glowMat);
    glow.position.y = 0.01;
    const spin = new THREE.Group();
    spin.add(wheel, glow);
    // One light on each trigram, switched on one after the other.
    const lightMat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: 0xffe9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    const lights: THREE.Sprite[] = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      const sp = new THREE.Sprite(lightMat.clone());
      sp.position.set(Math.sin(a) * TRIGRAM_RING, 0.02, Math.cos(a) * TRIGRAM_RING);
      sp.scale.setScalar(0.1);
      spin.add(sp);
      lights.push(sp);
    }
    holder.add(spin);

    // A wall of light round the circle: nothing inside gets out while it falls.
    const wallGeo = new THREE.CylinderGeometry(R, R, 3.2, 48, 1, true);
    const wallMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = 1.6;
    holder.add(wall);

    // The orbs: leave the back, rise on a curve, gather at the Thái Cực's place.
    const orbMats: THREE.SpriteMaterial[] = [];
    const orbs: THREE.Sprite[] = [];
    for (let k = 0; k < ORBS; k++) {
      const mat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const o = new THREE.Sprite(mat);
      o.scale.setScalar(0.9);
      holder.add(o);
      orbs.push(o);
      orbMats.push(mat);
    }
    // The ground circle (where it will land) for as long as it is there.
    fx.decal('circle_01', GOLD, { x: e.x, y: floor + 0.09, z: e.z }, 0, 0, R * 2.2, R * 2.2, fall + hold, true, 0.55);
    fx.decal('magic_01', color, { x: e.x, y: floor + 0.1, z: e.z }, 0, 0, R * 1.6, R * 1.9, fall + hold, true, 0.45);

    const W = R * 2.8; // (the disc and the trigrams are 0.3 and 0.42 of the texture)
    const life = fall + hold + 0.35;
    const tmp = new THREE.Vector3();
    fx.custom(holder, life, (_f, dt, age) => {
      const p = Math.min(1, age / fall); // 0 → 1 up to the landing
      // Orbs.
      const g = Math.min(1, age / GATHER);
      for (let k = 0; k < ORBS; k++) {
        const o = orbs[k]!;
        o.visible = age < GATHER + 0.15;
        if (!o.visible) continue;
        const f = g * g * (3 - 2 * g);
        tmp.set(start.x - e.x, start.y - floor, start.z - e.z).lerp(apex, f);
        const sway = Math.sin(Math.PI * g) * (k - (ORBS - 1) / 2) * 0.5;
        tmp.addScaledVector(side, sway);
        tmp.y += Math.sin(Math.PI * g) * 3;
        o.position.copy(tmp);
        orbMats[k]!.opacity = age < GATHER ? 1 : Math.max(0, 1 - (age - GATHER) / 0.15);
      }
      // The wheel forms at the top, then comes down slowly and ever faster, spinning up like a millstone.
      const rise = Math.min(1, Math.max(0, (age - GATHER * 0.5) / (GATHER * 0.5)));
      const descend = Math.min(1, Math.max(0, (age - GATHER) / Math.max(0.1, fall - GATHER)));
      spin.position.y = 0.15 + HIGH * (1 - descend * descend);
      spin.scale.setScalar(W * (0.2 + 0.8 * rise));
      spin.rotation.y += dt * SPIN; // (slowly, so the trigrams can be read)
      const out = age > fall + hold ? Math.max(0, 1 - (age - fall - hold) / 0.35) : 1;
      baseMat.opacity = 0.8 * rise * out;
      glowMat.opacity = 0.9 * p * rise * out;
      // The trigrams light up one after the other.
      for (let k = 0; k < lights.length; k++) {
        const on = Math.min(1, Math.max(0, (p - k / 9) * 9));
        const mat = lights[k]!.material as THREE.SpriteMaterial;
        mat.opacity = on * out * (0.7 + 0.3 * Math.sin(age * 9 + k));
        lights[k]!.scale.setScalar(0.07 + 0.05 * on);
      }
      wallMat.opacity = (age > GATHER ? Math.min(1, (age - GATHER) / 0.3) : 0) * 0.22 * out;
      // Sparks of light falling off its rim.
      if (rise > 0.5 && Math.random() < dt * 25) {
        const a = Math.random() * TAU;
        const r = R * (0.9 + Math.random() * 0.4);
        fx.sprite({ tex: 'star_01', color: GOLD, pos: { x: e.x + Math.cos(a) * r, y: floor + spin.position.y, z: e.z + Math.sin(a) * r }, vel: { x: 0, y: -2, z: 0 }, life: 0.5, size: 0.5, size1: 0.1 });
      }
    }, () => {
      geo.dispose();
      baseMat.dispose();
      glowMat.dispose();
      lightMat.dispose();
      for (const l of lights) (l.material as THREE.SpriteMaterial).dispose();
      wallGeo.dispose();
      wallMat.dispose();
      for (const m of orbMats) m.dispose();
    });
  }
}
