import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import { shake } from '../core/CameraManager.ts';

const PERSISTENT = new Set(['KIEP_CLOUD']);
const ONE_SHOT = new Set(['KIEP_ARC', 'KIEP_MARK', 'KIEP_BOLT']);
const PURPLE = 0x9b6bff;
const GLOW = 0xd8c2ff;

/**
 * Thiên Kiếp Lôi Kiếm: a violet storm cloud hangs over the wielder (smoke, crackling), the blade's
 * lightning chains from monster to monster in jagged purple arcs, and every few hits a thunderbolt
 * is marked on the ground (a closing ring) and falls out of the cloud.
 */
export class StormFx {
  private readonly fx: Particles;

  constructor(fx: Particles) {
    this.fx = fx;
  }

  handles(kind: string): boolean {
    return PERSISTENT.has(kind) || ONE_SHOT.has(kind);
  }

  create(e: ElementEffect): THREE.Object3D | null {
    return this.handles(e.kind) ? new THREE.Group() : null;
  }

  /** The cloud follows its wielder (the server moves the effect); a few smoke puffs and little flickers each frame. */
  animate(o: THREE.Object3D, e: ElementEffect, _age: number, _f: number, dt: number): boolean {
    if (ONE_SHOT.has(e.kind)) return true;
    if (e.kind !== 'KIEP_CLOUD') return false;
    const fx = this.fx;
    o.position.set(e.x, e.y, e.z);
    if (Math.random() < dt * 14) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.2 + Math.random() * 0.9;
      fx.sprite({ tex: 'smoke_01', color: Math.random() < 0.5 ? 0x3a2a66 : 0x5a3f9a, pos: { x: e.x + Math.cos(a) * r, y: e.y + (Math.random() - 0.3) * 0.5, z: e.z + Math.sin(a) * r }, vel: { x: -Math.sin(a) * 0.5, y: 0.1, z: Math.cos(a) * 0.5 }, life: 1.1, size: 0.9, size1: 1.7, additive: false, opacity: 0.65, spin: 0.6 });
    }
    // A flicker inside the cloud now and then, a small bolt down out of it more rarely.
    if (Math.random() < dt * 3) {
      fx.sprite({ tex: 'light_01', color: GLOW, pos: { x: e.x + (Math.random() - 0.5), y: e.y, z: e.z + (Math.random() - 0.5) }, life: 0.15, size: 1.5, size1: 0.6, opacity: 0.8 });
    }
    if (Math.random() < dt * 1.2) {
      let cur = new THREE.Vector3(e.x + (Math.random() - 0.5) * 0.8, e.y - 0.2, e.z + (Math.random() - 0.5) * 0.8);
      for (let k = 0; k < 3; k++) {
        const next = cur.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, -0.5 - Math.random() * 0.4, (Math.random() - 0.5) * 0.7));
        fx.beam(cur, next, 0xffffff, 0.07, 0.12);
        fx.beam(cur, next, PURPLE, 0.22, 0.16);
        cur = next;
      }
    }
    return true;
  }

  burst(e: ElementEffect, localId: string): void {
    const fx = this.fx;
    const local = e.owner === localId;
    switch (e.kind) {
      case 'KIEP_ARC': {
        // Chain lightning: a jagged violet arc (white core) from one monster to the next.
        const a = new THREE.Vector3(e.x, e.y1 || 1, e.z);
        const b = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        const segs = 6;
        let prev = a.clone();
        for (let k = 1; k <= segs; k++) {
          const next = a.clone().lerp(b, k / segs);
          if (k < segs) next.add(new THREE.Vector3((Math.random() - 0.5) * 1, (Math.random() - 0.5) * 1, (Math.random() - 0.5) * 1));
          fx.beam(prev, next, 0xffffff, 0.12, 0.16);
          fx.beam(prev, next, PURPLE, 0.45, 0.22);
          prev = next;
        }
        fx.sprite({ tex: 'light_01', color: GLOW, pos: b, life: 0.25, size: 2.2, size1: 0.6, opacity: 0.85 });
        fx.sparks(b, PURPLE, 6, 4);
        break;
      }
      case 'KIEP_MARK': {
        // The spot the thunderbolt will hit: a ring closing in over `y1` seconds, a growing glow.
        const r = e.y2 || 3;
        const wait = e.y1 || 1.2;
        fx.decal('circle_01', PURPLE, { x: e.x, y: 0.09, z: e.z }, 0, 0, r * 2.4, r * 0.9, wait, true, 0.85);
        fx.decal('magic_01', GLOW, { x: e.x, y: 0.1, z: e.z }, Math.random() * 6, 0, r * 0.4, r * 1.8, wait, true, 0.55);
        break;
      }
      case 'KIEP_BOLT': {
        // The thunderbolt: a thick violet bolt down out of the cloud, a ring and a flash where it lands.
        const r = e.y2 || 3;
        const ground = { x: e.x, y: 0, z: e.z };
        fx.bolt(ground, PURPLE, 18);
        fx.bolt({ x: e.x + (Math.random() - 0.5) * 1.5, y: 0, z: e.z + (Math.random() - 0.5) * 1.5 }, GLOW, 14);
        fx.decal('circle_01', GLOW, { x: e.x, y: 0.1, z: e.z }, 0, 0, 0.6, r * 2.4, 0.45, true, 0.9);
        fx.sprite({ tex: 'light_01', color: 0xffffff, pos: { x: e.x, y: 1.2, z: e.z }, life: 0.3, size: r * 1.2, size1: r * 3, opacity: 0.9 });
        fx.sparks({ x: e.x, y: 0.5, z: e.z }, PURPLE, 18, 7);
        shake(local ? 0.3 : 0.1);
        break;
      }
    }
  }
}
