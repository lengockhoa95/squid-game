import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';

const ONE_SHOT = new Set(['ROCK_THROW', 'ROCK_HIT', 'BOMB_DROP', 'WEB', 'HEAL_PULSE', 'BURROW', 'EMERGE', 'ECHO', 'SOUL_BURST']);

/**
 * Special monsters and mythic weapons: boulders, skull bombs, spider webs (and the cocoon on a
 * caught player), the dark healer's pulse, the crab digging in / out, the Thần Thoại twin's swing
 * and the Hồn Khí soul blast.
 */
export class MonsterFx {
  private readonly fx: Particles;
  private readonly w: WeaponFx;
  private readonly rockGeo = new THREE.DodecahedronGeometry(0.7, 0);
  private readonly rockMat = new THREE.MeshLambertMaterial({ color: 0x8a7a68, flatShading: true });
  private readonly bombGeo = new THREE.SphereGeometry(0.25, 10, 8);
  private readonly bombMat = new THREE.MeshLambertMaterial({ color: 0x222228 });
  private readonly chipGeo = new THREE.TetrahedronGeometry(0.15, 0);
  private readonly webMat = new THREE.MeshBasicMaterial({ color: 0xf4f4ff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, wireframe: true });
  private readonly cocoonGeo = new THREE.SphereGeometry(0.62, 10, 8).scale(1, 1.45, 1);
  /** Where a player is drawn (the cocoon follows them). */
  actorPos: (id: string) => THREE.Vector3 | null = () => null;

  constructor(fx: Particles, weapons: WeaponFx) {
    this.fx = fx;
    this.w = weapons;
  }

  handles(kind: string): boolean {
    return kind === 'COCOON' || ONE_SHOT.has(kind);
  }

  create(e: ElementEffect): THREE.Object3D | null {
    if (ONE_SHOT.has(e.kind)) return new THREE.Group();
    if (e.kind !== 'COCOON') return null;
    const g = new THREE.Group();
    const c = new THREE.Mesh(this.cocoonGeo, this.webMat);
    c.position.y = 0.9;
    g.add(c);
    return g;
  }

  animate(o: THREE.Object3D, e: ElementEffect, age: number, f: number): boolean {
    if (ONE_SHOT.has(e.kind)) return true;
    if (e.kind !== 'COCOON') return false;
    const p = this.actorPos(e.owner);
    if (p) o.position.copy(p);
    else o.position.set(e.x, 0, e.z);
    o.rotation.y = age * 2;
    o.scale.setScalar(Math.min(1, age * 5) * (f > 0.85 ? (1 - f) / 0.15 : 1));
    return true;
  }

  burst(e: ElementEffect, localId: string): void {
    const fx = this.fx;
    switch (e.kind) {
      case 'ROCK_THROW': {
        // A boulder lobbed high, a red ring where it will land.
        const from = new THREE.Vector3(e.x, e.y1 || 3, e.z);
        const to = new THREE.Vector3(e.x2, (e.y2 || 0) + 0.4, e.z2);
        fx.decal('circle_01', 0xff3b2f, { x: e.x2, y: (e.y2 || 0) + 0.08, z: e.z2 }, 0, 0, 3.4, 4.6, 1.3, false, 0.7);
        const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
        fx.lob(rock, from, to, 1.3, 6);
        const dummy = new THREE.Object3D();
        fx.custom(dummy, 1.3, () => {
          rock.rotation.x += 0.2;
          rock.rotation.z += 0.13;
          if (Math.random() < 0.4) fx.sprite({ tex: 'smoke_01', color: 0x9a8a78, pos: rock.position.clone(), life: 0.4, size: 0.5, size1: 1, additive: false, opacity: 0.6 });
        });
        break;
      }
      case 'ROCK_HIT': {
        const c = { x: e.x, y: (e.y1 || 0) + 0.3, z: e.z };
        this.w.groundHit({ x: e.x, y: (e.y1 || 0) + 0.05, z: e.z }, 2.4);
        this.w.debris(c, this.chipGeo, this.rockMat, 10, 7, 0.9);
        fx.smoke(c, 2, 5);
        const me = this.actorPos(localId);
        shake(me && Math.hypot(me.x - e.x, me.z - e.z) < 12 ? 0.3 : 0.08);
        break;
      }
      case 'BOMB_DROP': {
        const from = new THREE.Vector3(e.x, e.y1 || 6, e.z);
        const to = new THREE.Vector3(e.x2, (e.y2 || 0) + 0.25, e.z2);
        fx.decal('circle_01', 0xff7a2f, { x: e.x2, y: (e.y2 || 0) + 0.08, z: e.z2 }, 0, 0, 2.5, 3.2, 0.7, false, 0.7);
        const bomb = new THREE.Mesh(this.bombGeo, this.bombMat);
        fx.lob(bomb, from, to, 0.7, 0);
        break;
      }
      case 'WEB': {
        // A silk line shot from the spider to the player.
        const a = new THREE.Vector3(e.x, e.y1 || 0.6, e.z);
        const b = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        this.w.ribbon(a, b, 0xf4f4ff, 0.18, 0.9, 1, 'beam');
        fx.sprite({ tex: 'star_01', color: 0xffffff, pos: b, life: 0.4, size: 1.6, size1: 0.4 });
        const me = this.actorPos(localId);
        if (me && me.distanceTo(b) < 2) shake(0.2);
        break;
      }
      case 'HEAL_PULSE': {
        const r = e.y2 || 7;
        const y = (e.y1 || 0) + 0.1;
        fx.decal('circle_01', 0xb07dff, { x: e.x, y, z: e.z }, 0, 0, 0.5, r * 2.2, 0.6, true, 0.8);
        fx.decal('magic_01', 0xc77dff, { x: e.x, y: y + 0.02, z: e.z }, 0, 0, r * 0.5, r * 1.4, 0.8, true, 0.6);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          fx.sprite({ tex: 'magic_01', color: 0xc77dff, pos: { x: e.x + Math.cos(a) * r * 0.4, y: y + 0.5, z: e.z + Math.sin(a) * r * 0.4 }, vel: { x: 0, y: 1.8, z: 0 }, life: 0.7, size: 0.5, size1: 0.1 });
        }
        break;
      }
      case 'BURROW':
      case 'EMERGE': {
        const c = { x: e.x, y: 0.2, z: e.z };
        fx.decal('scorch_01', 0x5a3a1a, { x: e.x, y: 0.05, z: e.z }, Math.random() * 6, 0, 1.2, 1.8, 2, false, 0.7);
        this.w.debris(c, this.chipGeo, this.w.chipMat(0x7a5a3a), 8, 4, 0.7, 0.6);
        fx.smoke(c, 1.2, 4);
        break;
      }
      case 'ECHO': {
        // Thần Thoại: the red ghost twin flashes beside the player as it strikes.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const side = { x: e.x + Math.cos(yaw) * 0.7, y: (e.y1 || 0) + 1.3, z: e.z - Math.sin(yaw) * 0.7 };
        fx.sprite({ tex: 'light_01', color: 0xff3b4f, pos: side, life: 0.25, size: 1.4, size1: 0.3 });
        fx.sparks(side, 0xff7a8a, 5, 3);
        break;
      }
      case 'SOUL_BURST': {
        // Hồn Khí: a ring of souls bursting outward.
        const r = e.y2 || 7;
        const y = (e.y1 || 0) + 1;
        fx.sprite({ tex: 'light_01', color: 0x7cf7ff, pos: { x: e.x, y, z: e.z }, life: 0.5, size: 3, size1: r * 1.8 });
        fx.decal('circle_01', 0x7cf7ff, { x: e.x, y: (e.y1 || 0) + 0.1, z: e.z }, 0, 0, 1, r * 2.3, 0.6, true, 0.9);
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2;
          fx.sprite({ tex: 'twirl_01', color: k % 2 ? 0x7cf7ff : 0xd0fbff, pos: { x: e.x, y, z: e.z }, vel: { x: Math.cos(a) * r * 2, y: 1 + Math.random(), z: Math.sin(a) * r * 2 }, life: 0.55, size: 0.9, size1: 0.3, spin: 6 });
        }
        shake(e.owner === localId ? 0.45 : 0.12);
        break;
      }
    }
  }

  dispose(): void {
    this.rockGeo.dispose();
    this.rockMat.dispose();
    this.bombGeo.dispose();
    this.bombMat.dispose();
    this.chipGeo.dispose();
    this.webMat.dispose();
    this.cocoonGeo.dispose();
  }
}
