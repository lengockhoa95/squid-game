import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';
import { createWeaponModel } from '../player/characters.ts';

const KINDS = new Set(['FLYSWORD', 'SWORD_RAIN', 'SEAL', 'SHURI', 'SHURI2']);

/**
 * Tiên hiệp / ninja weapons: a flying sword out and back, a ring of swords raining down (Kiếm
 * Trận), the Phiên Thiên Ấn growing as it drops, spinning stars that split.
 */
export class MysticFx {
  private readonly fx: Particles;
  private readonly w: WeaponFx;
  private readonly sealGeo = new THREE.BoxGeometry(1, 0.7, 1);
  private readonly knobGeo = new THREE.BoxGeometry(0.45, 0.4, 0.45);
  private readonly sealMat = new THREE.MeshLambertMaterial({ color: 0x9a8f7a, emissive: 0x2a2010 });
  private readonly jadeMat = new THREE.MeshLambertMaterial({ color: 0x3fbf7f, emissive: 0x0a5a30 });
  private readonly starGeo: THREE.BufferGeometry;
  private readonly starMat = new THREE.MeshBasicMaterial({ color: 0xdfe6f0, side: THREE.DoubleSide });
  /** Where the owner is drawn (swords fly from the back and come back to it). */
  actorPos: (id: string) => THREE.Vector3 | null = () => null;

  constructor(fx: Particles, weapons: WeaponFx) {
    this.fx = fx;
    this.w = weapons;
    // A flat four-point star.
    const shape = new THREE.Shape();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k % 2 === 0 ? 0.3 : 0.09;
      if (k === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    this.starGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  }

  handles(kind: string): boolean {
    return KINDS.has(kind);
  }

  burst(e: ElementEffect, localId: string): void {
    const fx = this.fx;
    switch (e.kind) {
      case 'FLYSWORD': {
        // From the back fan to the target and back again, a light trail behind.
        const owner = this.actorPos(e.owner);
        const start = new THREE.Vector3(e.x, (owner?.y ?? 0) + 1.5, e.z);
        const end = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        const sword = createWeaponModel('weapon-sword');
        if (!sword) return;
        sword.scale.setScalar(1.6);
        const holder = new THREE.Group();
        holder.add(sword);
        sword.rotation.x = Math.PI / 2; // point along +z of the holder
        const dist = start.distanceTo(end);
        const out = Math.max(0.12, dist / 40);
        const life = out * 2 + 0.05;
        const tmp = new THREE.Vector3();
        let hit = false;
        fx.custom(holder, life, (_f, _dt, age) => {
          const back = this.actorPos(e.owner);
          const home = back ? tmp.set(back.x, back.y + 1.5, back.z) : start;
          if (age < out) {
            holder.position.lerpVectors(start, end, age / out);
            holder.lookAt(end);
          } else {
            if (!hit) {
              hit = true;
              fx.sparks(end, 0xbfe8ff, 5, 4);
            }
            const f = Math.min(1, (age - out) / out);
            holder.position.lerpVectors(end, home, f);
            holder.lookAt(home);
          }
          if (Math.random() < 0.7) fx.sprite({ tex: 'spark_01', color: 0xbfe8ff, pos: holder.position.clone(), life: 0.25, size: 0.5, size1: 0.1 });
        });
        break;
      }
      case 'SWORD_RAIN': {
        // Kiếm Trận: a ring of swords drops from the sky around the spot.
        const r = e.y2 || 3.5;
        fx.decal('magic_01', 0x9fd8ff, { x: e.x, y: 0.08, z: e.z }, 0, 0, r * 2, r * 2.4, 0.9, true, 0.8);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const to = new THREE.Vector3(e.x + Math.cos(a) * r * 0.8, 0.3, e.z + Math.sin(a) * r * 0.8);
          const from = to.clone().add(new THREE.Vector3(0, 12, 0));
          const sword = createWeaponModel('weapon-sword');
          if (!sword) continue;
          sword.scale.setScalar(2);
          sword.rotation.x = Math.PI; // point down
          const delay = k * 0.03;
          const holder = new THREE.Group();
          holder.add(sword);
          holder.position.copy(from);
          fx.custom(holder, 0.45 + delay + 0.4, (_f, _dt, age) => {
            const f = Math.min(1, Math.max(0, (age - delay) / 0.45));
            holder.position.lerpVectors(from, to, f * f);
            if (f >= 1 && age < 0.45 + delay + 0.03) fx.sparks(to, 0xbfe8ff, 3, 3);
          });
        }
        if (e.owner === localId) shake(0.3);
        break;
      }
      case 'SEAL': {
        // Phiên Thiên Ấn: a seal appears high above the target, grows huge and slams down.
        const r = e.y2 || 2.2;
        const ground = e.y1 || 0;
        const seal = new THREE.Group();
        const body = new THREE.Mesh(this.sealGeo, this.sealMat);
        const knob = new THREE.Mesh(this.knobGeo, this.jadeMat);
        knob.position.y = 0.55;
        seal.add(body, knob);
        const fall = 0.55;
        fx.decal('circle_01', 0x3fbf7f, { x: e.x2, y: ground + 0.08, z: e.z2 }, 0, 0, r * 0.5, r * 2.2, fall, false, 0.7);
        let landed = false;
        fx.custom(seal, fall + 0.5, (_f, _dt, age) => {
          const f = Math.min(1, age / fall);
          const size = 0.4 + (r * 1.5 - 0.4) * Math.min(1, f * 1.6);
          seal.scale.set(size, size, size);
          seal.position.set(e.x2, ground + 12 * (1 - f * f) + size * 0.35, e.z2);
          seal.rotation.y = age * 2;
          if (f >= 1 && !landed) {
            landed = true;
            this.w.groundHit({ x: e.x2, y: ground + 0.05, z: e.z2 }, r);
            fx.decal('scorch_01', 0x3a3020, { x: e.x2, y: ground + 0.06, z: e.z2 }, Math.random() * 6, 0, r * 1.5, r * 2, 2, false, 0.6);
            for (let k = 0; k < 14; k++) {
              const a = (k / 14) * Math.PI * 2;
              fx.sprite({ tex: 'smoke_01', color: 0xa09080, pos: { x: e.x2 + Math.cos(a) * r, y: ground + 0.3, z: e.z2 + Math.sin(a) * r }, vel: { x: Math.cos(a) * 5, y: 1, z: Math.sin(a) * 5 }, life: 0.7, size: 1, size1: 2.2, additive: false, opacity: 0.7 });
            }
            const me = this.actorPos(localId);
            shake(me && Math.hypot(me.x - e.x2, me.z - e.z2) < 15 ? 0.4 : 0.1);
          }
          if (age > fall + 0.3) seal.scale.multiplyScalar(Math.max(0.01, 1 - (age - fall - 0.3) * 5));
        });
        break;
      }
      case 'SHURI':
      case 'SHURI2': {
        // A spinning star along its segment.
        const from = new THREE.Vector3(e.x, e.y1 || 1, e.z);
        const to = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        const star = new THREE.Mesh(this.starGeo, this.starMat);
        const life = Math.max(0.05, from.distanceTo(to) / 32);
        const delay = e.kind === 'SHURI2' ? 5 / 32 : 0; // the split stars leave when the first one gets there
        star.visible = delay === 0;
        fx.custom(star, life + delay, (_f, _dt, age) => {
          if (age < delay) return;
          star.visible = true;
          const f = Math.min(1, (age - delay) / life);
          star.position.lerpVectors(from, to, f);
          star.rotation.y += 0.6;
          if (f >= 1) fx.sparks(to, 0xdfe6f0, 3, 3);
        });
        if (e.kind === 'SHURI2' && Math.random() < 0.5) {
          const ghost = from.clone();
          this.fx.custom(new THREE.Object3D(), delay + 0.05, (_f, _dt, age) => {
            if (age >= delay) fx.sprite({ tex: 'light_01', color: 0xbfc8ff, pos: ghost, life: 0.2, size: 0.8, size1: 0.2 });
          });
        }
        break;
      }
    }
  }

  dispose(): void {
    this.sealGeo.dispose();
    this.knobGeo.dispose();
    this.sealMat.dispose();
    this.jadeMat.dispose();
    this.starGeo.dispose();
    this.starMat.dispose();
  }
}
