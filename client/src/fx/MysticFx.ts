import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';
import { createWeaponModel } from '../player/characters.ts';
import { dotTexture } from './WeaponFx.ts';

const KINDS = new Set(['FLYSWORD', 'SWORD_RAIN', 'SEAL', 'SHURI', 'SHURI2', 'QUYEN', 'GATE', 'PUNCH', 'GIANT_SWORD', 'AVATAR_STRIKE']);
/** Bát Môn aura colour by gate (1–8): gold → orange → red → crimson. */
/** Bát Môn: gates open per player (from the GATE flashes) — the aura, and Tự Đánh's reach. */
export const openGates = new Map<string, number>();
export const GATE_COLOR = [0xffffff, 0xfff0a0, 0xffd23f, 0xffb02f, 0xff8a2f, 0xff6a2f, 0xff4a2f, 0xff2a3a, 0xff1a4a];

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
  private readonly ringGeo = new THREE.RingGeometry(0.45, 0.6, 24);
  private readonly starMat = new THREE.MeshBasicMaterial({ color: 0xdfe6f0, side: THREE.DoubleSide });
  private readonly gates = openGates;
  private auraT = 0;
  /** Where the owner is drawn (swords fly from the back and come back to it). */
  actorPos: (id: string) => THREE.Vector3 | null = () => null;
  /** Pháp Tướng: attack size for a player (1 = normal), see ElementEffectsView.giant. */
  giant: (owner: string) => number = () => 1;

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
        const start = new THREE.Vector3(e.x, (owner?.y ?? 0) + 1.5 * this.giant(e.owner), e.z);
        const end = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        const sword = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
        if (!sword) return;
        sword.scale.setScalar(3.2); // a long flying blade
        const holder = new THREE.Group();
        holder.add(sword);
        sword.rotation.x = Math.PI / 2; // point along +z of the holder
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0x9fe8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
        halo.scale.set(1.2, 1.2, 1);
        holder.add(halo);

        const dist = start.distanceTo(end);
        const out = Math.max(0.12, dist / 40);
        const life = out * 2 + 0.05;
        const trail = this.w.ribbon(start, start.clone(), 0x9fe8ff, 0.35, life, 1, 'tail');
        const tail = new THREE.Vector3();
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
          // A light trail a couple of metres behind the blade.
          const dir = tail.copy(holder.position).sub(start);
          trail.set(dir.lengthSq() > 4 ? holder.position.clone().sub(dir.normalize().multiplyScalar(2.2)) : start, holder.position);
          if (Math.random() < 0.7) fx.sprite({ tex: 'spark_01', color: 0xbfe8ff, pos: holder.position.clone(), life: 0.25, size: 0.6, size1: 0.1 });
        }, () => halo.material.dispose());
        break;
      }
      case 'AVATAR_STRIKE': {
        // Pháp Tướng's giant strike: a huge golden arc (melee) or a broad beam of light (ranged).
        const owner = this.actorPos(e.owner);
        const y = (owner?.y ?? 0) + 1.6;
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const size = e.y2 || 5;
        if (Math.round(e.y1) === 1) {
          const a = new THREE.Vector3(e.x, y + 1.2, e.z);
          const b = new THREE.Vector3(e.x2, y, e.z2);
          this.w.ribbon(a, b, 0xffe9a0, 1.3, 0.3, 1, 'beam');
          this.w.ribbon(a, b, 0xffffff, 0.4, 0.22, 1, 'beam');
          fx.sprite({ tex: 'light_01', color: 0xffe9a0, pos: b, life: 0.3, size: 3, size1: 0.6 });
        } else {
          fx.arc({ x: e.x, y: y - 0.6, z: e.z }, yaw, size * 0.25, size, 1.05, 0, 0xffe9a0, 0.3, true);
          fx.arc({ x: e.x, y: y - 0.4, z: e.z }, yaw, size * 0.7, size * 1.05, 1.05, 0, 0xffffff, 0.22, true);
        }
        if (e.owner === localId) shake(0.1);
        break;
      }
      case 'GIANT_SWORD': {
        // Kiếm Dài: a giant phantom sword repeats the cut — sweeping sideways or slamming down.
        const overhead = Math.round(e.y1) === 1;
        const size = e.y2 || 6;
        const sword = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
        if (!sword) return;
        const mat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
        sword.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.material = mat;
        });
        sword.scale.setScalar(size / 0.7);
        const pivot = new THREE.Group();
        pivot.add(sword);
        const holder = new THREE.Group();
        holder.add(pivot);
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const owner = this.actorPos(e.owner);
        holder.position.set(e.x, (owner?.y ?? 0) + (overhead ? 0.4 : 1.1), e.z);
        holder.rotation.y = yaw;
        const life = overhead ? 0.42 : 0.36;
        let landed = false;
        fx.custom(holder, life, (f) => {
          if (overhead) {
            // From straight up to flat on the ground ahead.
            const k = Math.min(1, f / 0.7);
            pivot.rotation.x = (k * k) * (Math.PI / 2);
            if (k >= 1 && !landed) {
              landed = true;
              for (let i = 1; i <= 6; i++) {
                const t = i / 6;
                const p = { x: e.x + (e.x2 - e.x) * t, y: 0.08, z: e.z + (e.z2 - e.z) * t };
                fx.decal('scorch_01', 0x2a2a3a, p, Math.random() * 6, 0, 1.2, 1.8, 1.4, false, 0.6);
                fx.sprite({ tex: 'smoke_01', color: 0xbfd8ff, pos: { x: p.x, y: 0.4, z: p.z }, vel: { x: 0, y: 2, z: 0 }, life: 0.5, size: 1, size1: 2, additive: false, opacity: 0.6 });
              }
              this.w.groundHit({ x: e.x2, y: 0.05, z: e.z2 }, 2.5);
              shake(e.owner === localId ? 0.45 : 0.12);
            }
          } else {
            // Lying flat, swinging across the front.
            pivot.rotation.x = Math.PI / 2;
            pivot.rotation.y = 0;
            holder.rotation.y = yaw + 1.25 - 2.5 * Math.min(1, f / 0.8);
          }
          mat.opacity = 0.6 * (f > 0.75 ? (1 - f) / 0.25 : 1);
        }, () => mat.dispose());
        if (!overhead) {
          fx.arc({ x: e.x, y: (owner?.y ?? 0) + 1, z: e.z }, yaw, size * 0.3, size, 1.25, 0, 0xbfe8ff, 0.35, true);
          if (e.owner === localId) shake(0.2);
        }
        break;
      }
      case 'PUNCH': {
        // Bát Môn punch: a knuckle flash at the fist, a shock ring pushed forward, speed lines.
        const gate = Math.round(e.y2);
        const color = gate > 0 ? GATE_COLOR[Math.min(8, gate)]! : 0xfff0d0;
        // Inside Pháp Tướng the giant throws the punch: higher up and bigger.
        const gp = this.giant(e.owner);
        const y = (e.y1 || 1) + (gp - 1) * 1.1;
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const hit = { x: e.x + (e.x2 - e.x) * 0.7, y, z: e.z + (e.z2 - e.z) * 0.7 };
        fx.sprite({ tex: 'star_01', color, pos: hit, life: 0.16, size: 0.6 * gp, size1: (1.6 + gate * 0.12) * gp, spin: 6 });
        fx.sprite({ tex: 'light_01', color, pos: hit, life: 0.12, size: 1.2 * gp, size1: 0.3 });
        // The ring: a flat disc facing forward, flying a little and growing.
        const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        ring.rotation.y = yaw;
        const from = new THREE.Vector3(hit.x, y, hit.z);
        const to = new THREE.Vector3(e.x2 + Math.sin(yaw) * 0.6, y, e.z2 + Math.cos(yaw) * 0.6);
        fx.custom(ring, 0.22, (f) => {
          ring.position.lerpVectors(from, to, f);
          ring.scale.setScalar((0.4 + f * (1.2 + gate * 0.1)) * gp);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - f);
        }, () => (ring.material as THREE.Material).dispose());
        for (let k = 0; k < 3; k++) {
          const side = (k - 1) * 0.35;
          const a = new THREE.Vector3(e.x + Math.cos(yaw) * side, y + (k - 1) * 0.15, e.z - Math.sin(yaw) * side);
          const b = a.clone().add(new THREE.Vector3(Math.sin(yaw) * 2.2, 0, Math.cos(yaw) * 2.2));
          this.w.ribbon(a, b, color, 0.06, 0.12, 1, 'tail');
        }
        break;
      }
      case 'GATE': {
        const level = Math.round(e.y1);
        const before = this.gates.get(e.owner) ?? 0;
        if (level > 0) this.gates.set(e.owner, level);
        else this.gates.delete(e.owner);
        if (level > before) {
          // A gate bursts open: a ring of steam and light.
          const p = this.actorPos(e.owner);
          const c = { x: p?.x ?? e.x, y: (p?.y ?? 0) + 1, z: p?.z ?? e.z };
          fx.sprite({ tex: 'light_01', color: GATE_COLOR[level]!, pos: c, life: 0.35, size: 1, size1: 2.5 + level * 0.3 });
          fx.decal('circle_01', GATE_COLOR[level]!, { x: c.x, y: c.y - 0.9, z: c.z }, 0, 0, 0.5, 2 + level * 0.4, 0.4, true, 0.8);
          if (e.owner === localId) shake(0.05 + level * 0.02);
        }
        break;
      }
      case 'QUYEN': {
        // Quyền ảnh: a glowing giant fist flies down the line (gate 8: a huge one).
        const gate = Math.round(e.y1);
        const huge = gate >= 8;
        const fist = createWeaponModel('proc:fist');
        if (!fist) return;
        const mat = new THREE.MeshBasicMaterial({ color: GATE_COLOR[Math.min(8, gate)]!, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
        fist.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.material = mat;
        });
        const holder = new THREE.Group();
        fist.rotation.x = Math.PI / 2; // knuckles forward
        holder.add(fist);
        const owner = this.actorPos(e.owner);
        // Inside Pháp Tướng the giant fists come from the giant (higher, bigger).
        const gq = this.giant(e.owner);
        const y = (owner?.y ?? 0) + (huge ? 1.6 : 1) * gq;
        const from = new THREE.Vector3(e.x, y, e.z);
        const to = new THREE.Vector3(e.x2, Math.max(1, y - (gq - 1) * 0.8), e.z2);
        const size = (huge ? 26 : 9 + gate * 1.2) * (gq > 1 ? 1.5 : 1);
        const life = huge ? 0.45 : 0.28;
        fx.custom(holder, life, (f) => {
          holder.position.lerpVectors(from, to, Math.min(1, f * 1.3));
          holder.lookAt(to);
          holder.scale.setScalar(size * (0.6 + 0.4 * Math.min(1, f * 3)));
          mat.opacity = 0.75 * (1 - Math.max(0, f - 0.6) / 0.4);
        }, () => mat.dispose());
        if (huge) {
          fx.decal('circle_01', 0xff2a3a, { x: e.x2, y: 0.08, z: e.z2 }, 0, 0, 1, (e.y2 || 4.5) * 2.4, 0.5, true, 0.9);
          this.w.groundHit({ x: e.x2, y: 0.05, z: e.z2 }, 3);
          shake(e.owner === localId ? 0.6 : 0.2);
        } else if (e.owner === localId) shake(0.08);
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
          const sword = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
          if (!sword) continue;
          sword.scale.setScalar(3);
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
        const from = new THREE.Vector3(e.x, (e.y1 || 1) + (this.giant(e.owner) - 1) * 1.1, e.z);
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

  /** Per frame: steam and light rising around players with open gates. */
  tick(dt: number): void {
    this.auraT += dt;
    for (const [id, level] of this.gates) {
      const p = this.actorPos(id);
      if (!p || Math.random() > dt * (4 + level * 3)) continue;
      const a = Math.random() * Math.PI * 2;
      this.fx.sprite({
        tex: level >= 6 ? 'flame_01' : 'smoke_01',
        color: GATE_COLOR[level]!,
        pos: { x: p.x + Math.cos(a) * 0.4, y: p.y + 0.2 + Math.random() * 0.8, z: p.z + Math.sin(a) * 0.4 },
        vel: { x: 0, y: 1.5 + level * 0.2, z: 0 },
        life: 0.6,
        size: 0.4 + level * 0.06,
        size1: 0.9 + level * 0.1,
        opacity: 0.7,
      });
    }
  }

  dispose(): void {
    this.sealGeo.dispose();
    this.knobGeo.dispose();
    this.sealMat.dispose();
    this.jadeMat.dispose();
    this.starGeo.dispose();
    this.ringGeo.dispose();
    this.starMat.dispose();
  }
}
