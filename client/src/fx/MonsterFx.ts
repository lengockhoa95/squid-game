import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';
import { createWeaponModel } from '../player/characters.ts';

/** Giant-orb sphere colours (index = ELEMENT_IDS index + 1; 0 = no element). */
const SPHERE_COLOR = [0xd0b0ff, 0xc9a27e, 0x3a9fff, 0xfff27a, 0x7bffb0, 0xff7a2f, 0xd27dff, 0x7bffb0, 0x9b7bff, 0x8a5aff];

const ONE_SHOT = new Set([
  'ROCK_THROW', 'ROCK_HIT', 'BOMB_DROP', 'WEB', 'HEAL_PULSE', 'BURROW', 'EMERGE', 'ECHO', 'KING', 'SOUL_BURST',
  'THORNS', 'UNDYING', 'GRAB', 'TITAN_THROW', 'KICK', 'CHUNK_THROW', 'SHARK_LEAP', 'BRIDGE', 'BLOCK',
  'TD_SWEEP_WARN', 'TD_SWEEP', 'TD_CROSS', 'TD_PULL', 'TD_STEAL', 'TD_GROW', 'FIRE_RING', 'SHOCK_RING', 'AXE_SPIN',
]);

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
  private readonly chunkGeo = new THREE.BoxGeometry(2.2, 1.6, 1.2);
  private readonly chunkMat = new THREE.MeshLambertMaterial({ color: 0xc9a27e, flatShading: true });
  private readonly cocoonGeo = new THREE.SphereGeometry(0.62, 10, 8).scale(1, 1.45, 1);
  /** Where a player is drawn (the cocoon follows them). */
  actorPos: (id: string) => THREE.Vector3 | null = () => null;

  constructor(fx: Particles, weapons: WeaponFx) {
    this.fx = fx;
    this.w = weapons;
  }

  handles(kind: string): boolean {
    return kind === 'COCOON' || kind === 'IFRAME' || kind === 'ESPHERE' || kind === 'TD_ORBIT' || ONE_SHOT.has(kind);
  }

  private readonly orbitMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly bubbleGeo = new THREE.SphereGeometry(1.05, 20, 14);
  private readonly bubbleMat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });

  create(e: ElementEffect): THREE.Object3D | null {
    if (ONE_SHOT.has(e.kind)) return new THREE.Group();
    if (e.kind === 'TD_ORBIT') {
      // Thiên Đế (phase 3): phantom swords circling it.
      const g = new THREE.Group();
      for (let k = 0; k < 6; k++) {
        const sw = createWeaponModel('obj:LongSword');
        if (!sw) continue;
        sw.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.material = this.orbitMat;
        });
        sw.scale.setScalar(2.6);
        const pivot = new THREE.Group();
        pivot.rotation.y = (k / 6) * Math.PI * 2;
        sw.position.set(e.y2 || 4, 0, 0);
        sw.rotation.z = Math.PI / 2;
        pivot.add(sw);
        g.add(pivot);
      }
      return g;
    }
    if (e.kind === 'ESPHERE') {
      // Găng Nguyên Tố giant orb: a glowing sphere of the element, a brighter core.
      const color = SPHERE_COLOR[Math.round(e.y1)] ?? 0xd0b0ff;
      const g = new THREE.Group();
      const shell = new THREE.Mesh(this.bubbleGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      shell.name = 'shell';
      const core = new THREE.Mesh(this.bubbleGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
      core.scale.setScalar(0.35);
      core.name = 'core';
      g.add(shell, core);
      // A handful of smaller orbs swirling inside (they fly out and burst when it fades).
      for (let k = 0; k < 5; k++) {
        const orb = new THREE.Mesh(this.bubbleGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
        orb.scale.setScalar(0.22);
        orb.name = `orb${k}`;
        g.add(orb);
      }
      g.userData.color = color;
      return g;
    }
    if (e.kind === 'IFRAME') {
      // Just revived: a golden bubble (blinks out at the end).
      const g = new THREE.Group();
      const b = new THREE.Mesh(this.bubbleGeo, this.bubbleMat);
      b.position.y = 0.9;
      g.add(b);
      return g;
    }
    if (e.kind !== 'COCOON') return null;
    const g = new THREE.Group();
    const c = new THREE.Mesh(this.cocoonGeo, this.webMat);
    c.position.y = 0.9;
    g.add(c);
    return g;
  }

  animate(o: THREE.Object3D, e: ElementEffect, age: number, f: number): boolean {
    if (ONE_SHOT.has(e.kind)) return true;
    if (e.kind === 'TD_ORBIT') {
      o.position.set(e.x, e.y + 2.2, e.z);
      o.rotation.y = age * 2.4;
      return true;
    }
    if (e.kind === 'ESPHERE') {
      const r = e.y2 || 3;
      o.position.set(e.x, e.y, e.z);
      const grow = Math.min(1, age * 6) * (f > 0.85 ? (1 - f) / 0.15 : 1);
      const pulse = 1 + Math.sin(age * 7) * 0.04;
      o.scale.setScalar(Math.max(0.01, r * grow * pulse));
      o.position.y = e.y + r * 0.4;
      const core = o.getObjectByName('core');
      if (core) core.rotation.y += 0.05;
      for (let k = 0; k < 5; k++) {
        const orb = o.children[2 + k];
        if (!orb) break;
        const a = age * (1.6 + k * 0.15) + (k / 5) * Math.PI * 2;
        orb.position.set(Math.cos(a) * 0.5, Math.sin(age * 2.3 + k) * 0.3, Math.sin(a) * 0.5);
      }
      // Swirling motes inside.
      if (Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * r * 0.9;
        this.fx.sprite({ tex: 'twirl_01', color: o.userData.color as number, pos: { x: e.x + Math.cos(a) * rr, y: o.position.y + (Math.random() - 0.5) * r, z: e.z + Math.sin(a) * rr }, vel: { x: -Math.sin(a) * 2, y: 0.5, z: Math.cos(a) * 2 }, life: 0.5, size: 0.5, size1: 0.15, spin: 4 });
      }
      return true;
    }
    if (e.kind === 'IFRAME') {
      const p = this.actorPos(e.owner);
      if (p) o.position.copy(p);
      o.visible = f < 0.7 || Math.floor(age * 10) % 2 === 0;
      o.scale.setScalar(1 + Math.sin(age * 6) * 0.04);
      return true;
    }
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
      case 'CHUNK_THROW': {
        // Cự Nhân (enraged) rips off a block of wall and hurls it at the gate.
        const from = new THREE.Vector3(e.x, e.y1 || 9, e.z);
        const to = new THREE.Vector3(e.x2, (e.y2 || 0) + 0.8, e.z2);
        fx.decal('circle_01', 0xff3b2f, { x: e.x2, y: (e.y2 || 0) + 0.08, z: e.z2 }, 0, 0, 5, 9, 1.6, false, 0.8);
        const chunk = new THREE.Mesh(this.chunkGeo, this.chunkMat);
        fx.lob(chunk, from, to, 1.6, 8);
        const dummy = new THREE.Object3D();
        fx.custom(dummy, 1.6, () => {
          chunk.rotation.x += 0.08;
          chunk.rotation.y += 0.05;
        });
        break;
      }
      case 'TD_SWEEP_WARN': {
        // A red arc on the ground filling up until the twin swords sweep.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const r = e.y2 || 7;
        fx.arc({ x: e.x, y: 0.12, z: e.z }, yaw, 1, r, 1.3, -Math.PI / 2, 0xff2a2a, e.y1 || 0.8, true);
        break;
      }
      case 'TD_SWEEP': {
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const r = e.y2 || 7;
        const y = (e.y1 || 1.5) + 2;
        fx.arc({ x: e.x, y, z: e.z }, yaw, r * 0.3, r, 1.3, 0, 0xffe9a0, 0.3, true);
        fx.arc({ x: e.x, y: y - 1.2, z: e.z }, yaw, r * 0.5, r * 1.05, 1.3, 0, 0xffffff, 0.25, true);
        const me = this.actorPos(localId);
        if (me && Math.hypot(me.x - e.x, me.z - e.z) < r + 3) shake(0.35);
        break;
      }
      case 'TD_PULL': {
        // Thiên Đế draws everyone up: a golden vortex round it, rays reaching out, the ground glowing.
        const r = e.y2 || 7;
        const y = (e.y1 || 1.5) + 1;
        fx.decal('magic_01', 0xffd24a, { x: e.x, y: 0.1, z: e.z }, 0, 0, r * 0.5, r * 2.6, 5, true, 0.7);
        fx.decal('circle_01', 0xffe9a0, { x: e.x, y: 0.08, z: e.z }, 0, 0, r * 3, r * 0.5, 1.2, false, 0.8);
        let next = 0;
        fx.custom(new THREE.Object3D(), 5, (_f, _dt, age) => {
          if (age < next) return;
          next = age + 0.08;
          for (let k = 0; k < 3; k++) {
            const a = Math.random() * Math.PI * 2;
            const d = r * (0.8 + Math.random() * 0.8);
            fx.sprite({ tex: 'twirl_01', color: Math.random() < 0.5 ? 0xffd24a : 0xfff4c0, pos: { x: e.x + Math.cos(a) * d, y: y + Math.random() * 5, z: e.z + Math.sin(a) * d }, vel: { x: -Math.cos(a) * d * 0.8 - Math.sin(a) * 4, y: 1, z: -Math.sin(a) * d * 0.8 + Math.cos(a) * 4 }, life: 0.7, size: 1.2, size1: 0.3, spin: 5, opacity: 0.8 });
          }
        });
        fx.sprite({ tex: 'light_01', color: 0xffd24a, pos: { x: e.x, y: y + 2, z: e.z }, life: 0.6, size: 4, size1: 14, opacity: 0.8 });
        shake(0.3);
        break;
      }
      case 'TD_STEAL': {
        // A Pháp Tướng torn away: a golden figure of light flies from the player into Thiên Đế.
        const from = new THREE.Vector3(e.x, e.y1 || 2, e.z);
        const to = new THREE.Vector3(e.x2, e.y2 || 4, e.z2);
        this.w.ribbon(from, to, 0xffd24a, 1.6, 1.2, 0.3, 'tail');
        this.w.ribbon(from, to, 0xffffff, 0.5, 1, 0.3, 'tail');
        const orb = new THREE.Object3D();
        fx.custom(orb, 1, (f) => {
          const p = from.clone().lerp(to, f * f);
          fx.sprite({ tex: 'light_01', color: 0xffd24a, pos: p, life: 0.25, size: 3.5 * (1 - f * 0.5), size1: 1, opacity: 0.9 });
          if (Math.random() < 0.5) fx.sprite({ tex: 'star_01', color: 0xffffff, pos: p, vel: { x: (Math.random() - 0.5) * 3, y: Math.random() * 2, z: (Math.random() - 0.5) * 3 }, life: 0.5, size: 0.6, size1: 0.1, spin: 4 });
        });
        fx.sprite({ tex: 'star_01', color: 0xffd24a, pos: from, life: 0.5, size: 2, size1: 6, spin: 3 });
        break;
      }
      case 'TD_GROW': {
        // Thiên Đế grows giant (or its last soul breaks): a blinding burst and a shock ring.
        const r = e.y2 || 9;
        const y = (e.y1 || 1.5) + 4;
        fx.sprite({ tex: 'light_01', color: 0xffffff, pos: { x: e.x, y, z: e.z }, life: 0.5, size: r, size1: r * 3, opacity: 0.9 });
        fx.sprite({ tex: 'star_01', color: 0xffd24a, pos: { x: e.x, y, z: e.z }, life: 0.7, size: r * 0.8, size1: r * 2.6, spin: 2 });
        fx.decal('circle_01', 0xffd24a, { x: e.x, y: 0.1, z: e.z }, 0, 0, 1, r * 4, 0.7, true, 0.9);
        this.w.fist.impact(new THREE.Vector3(e.x, 1, e.z), 0xffd24a, r * 0.5, 2);
        shake(0.5);
        break;
      }
      case 'TD_CROSS': {
        // Two long red lines through Thiên Đế light up, then the cross slam.
        const a0 = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const len = Math.hypot(e.x2 - e.x, e.z2 - e.z) || 15;
        const wind = e.y1 || 1;
        for (const a of [a0, a0 + Math.PI / 2]) {
          const p = new THREE.Vector3(e.x - Math.sin(a) * len, 0.15, e.z - Math.cos(a) * len);
          const q = new THREE.Vector3(e.x + Math.sin(a) * len, 0.15, e.z + Math.cos(a) * len);
          this.w.ribbon(p, q, 0xff2a2a, (e.y2 || 2) * 2, wind, 0.2, 'beam');
        }
        let done = false;
        fx.custom(new THREE.Object3D(), wind + 0.05, (_f, _dt, age) => {
          if (done || age < wind) return;
          done = true;
          for (const a of [a0, a0 + Math.PI / 2]) {
            const p = new THREE.Vector3(e.x - Math.sin(a) * len, 1, e.z - Math.cos(a) * len);
            const q = new THREE.Vector3(e.x + Math.sin(a) * len, 1, e.z + Math.cos(a) * len);
            this.w.ribbon(p, q, 0xffe9a0, 2.2, 0.35, 1, 'beam');
            this.w.ribbon(p, q, 0xffffff, 0.8, 0.3, 1, 'beam');
          }
          this.w.groundHit({ x: e.x, y: 0.05, z: e.z }, 3);
          shake(0.45);
        });
        break;
      }
      case 'FIRE_RING': {
        // Hỏa Long (phase 3): a ring of fire bursting out from where it lands.
        const r = e.y2 || 9;
        for (let k = 0; k < 28; k++) {
          const a = (k / 28) * Math.PI * 2;
          fx.sprite({ tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f, pos: { x: e.x, y: (e.y1 || 0) + 0.6, z: e.z }, vel: { x: Math.cos(a) * r * 2.2, y: 1, z: Math.sin(a) * r * 2.2 }, life: 0.5, size: 1.2, size1: 2.6, spin: 3 });
        }
        fx.decal('circle_01', 0xff5a1a, { x: e.x, y: 0.1, z: e.z }, 0, 0, 1, r * 2.2, 0.6, true, 0.9);
        fx.decal('scorch_01', 0x2a1a10, { x: e.x, y: 0.06, z: e.z }, Math.random() * 6, 0, r, r * 1.6, 2.5, false, 0.6);
        shake(0.35);
        break;
      }
      case 'SHOCK_RING': {
        const r = e.y2 || 5;
        fx.decal('circle_01', 0xd8c0a0, { x: e.x, y: 0.1, z: e.z }, 0, 0, r * 1.6, r * 2.3, 0.35, false, 0.85);
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          fx.sprite({ tex: 'smoke_01', color: 0xa08a70, pos: { x: e.x + Math.cos(a) * r, y: 0.3, z: e.z + Math.sin(a) * r }, vel: { x: Math.cos(a) * 2, y: 1.5, z: Math.sin(a) * 2 }, life: 0.5, size: 0.8, size1: 1.6, additive: false, opacity: 0.7 });
        }
        break;
      }
      case 'AXE_SPIN': {
        // Minotaur (phase 3): a whirlwind around it for a few seconds.
        const secs = e.y1 || 3;
        const r = e.y2 || 9;
        const c = new THREE.Object3D();
        fx.custom(c, secs, (_f, _dt, age) => {
          if (Math.random() < 0.7) {
            const a = age * 9 + Math.random() * 0.5;
            const rr = 1 + Math.random() * r * 0.6;
            fx.sprite({ tex: 'twirl_01', color: 0xd8c8b0, pos: { x: e.x + Math.cos(a) * rr, y: 0.6 + Math.random() * 2, z: e.z + Math.sin(a) * rr }, vel: { x: -Math.sin(a) * 6, y: 0.5, z: Math.cos(a) * 6 }, life: 0.4, size: 1, size1: 0.3, spin: 8, additive: false, opacity: 0.7 });
          }
        });
        break;
      }
      case 'BLOCK': {
        // Khiên: sparks off the shield, toward the hit.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const c = { x: e.x + Math.sin(yaw) * 0.6, y: e.y1 || 1, z: e.z + Math.cos(yaw) * 0.6 };
        fx.sprite({ tex: 'light_01', color: 0xdfe8ff, pos: c, life: 0.15, size: 1.2, size1: 0.3 });
        fx.sparks(c, 0xffe08a, 6, 4);
        break;
      }
      case 'BRIDGE': {
        // Cầu Kéo: chains rattle, dust off the deck.
        for (let k = 0; k < 8; k++) fx.sprite({ tex: 'smoke_01', color: 0x9a8a78, pos: { x: e.x + (Math.random() - 0.5) * 3, y: 0.4, z: e.z + (Math.random() - 0.5) * 3 }, vel: { x: 0, y: 1.5, z: 0 }, life: 0.8, size: 0.8, size1: 1.8, additive: false, opacity: 0.6 });
        fx.sparks({ x: e.x2, y: 1, z: e.z2 }, 0xffd23f, 5, 2);
        break;
      }
      case 'SHARK_LEAP': {
        // Đêm Cá Mập: a shark bursts out of the moat onto the bank.
        const from = { x: e.x, y: 0.2, z: e.z };
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2;
          fx.sprite({ tex: 'circle_01', color: 0xbfe8ff, pos: from, vel: { x: Math.cos(a) * 3 + (e.x2 - e.x) * 1.5, y: 4 + Math.random() * 3, z: Math.sin(a) * 3 + (e.z2 - e.z) * 1.5 }, life: 0.6, size: 0.35, size1: 0.1, opacity: 0.9 });
        }
        fx.decal('circle_01', 0x9fd8ff, { x: e.x, y: 0.1, z: e.z }, 0, 0, 0.5, 3, 0.5, true, 0.7);
        this.w.ribbon(new THREE.Vector3(e.x, 0.3, e.z), new THREE.Vector3(e.x2, 1, e.z2), 0xdff4ff, 0.6, 0.35, 1, 'tail');
        const me = this.actorPos(localId);
        if (me && Math.hypot(me.x - e.x2, me.z - e.z2) < 2) shake(0.3);
        break;
      }
      case 'KICK': {
        // Đá văng: a sweep of dust from its foot toward the victim.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        fx.arc({ x: e.x, y: 0.6, z: e.z }, yaw, 1.5, 4.5, 0.9, 0, 0xffe0b0, 0.35);
        for (let k = 0; k < 10; k++) {
          const a = yaw + (Math.random() - 0.5) * 1.4;
          fx.sprite({ tex: 'smoke_01', color: 0xb09a7a, pos: { x: e.x + Math.sin(a) * 1.5, y: 0.4, z: e.z + Math.cos(a) * 1.5 }, vel: { x: Math.sin(a) * 9, y: 2, z: Math.cos(a) * 9 }, life: 0.5, size: 0.8, size1: 1.8, additive: false, opacity: 0.7 });
        }
        const me = this.actorPos(localId);
        if (me && Math.hypot(me.x - e.x2, me.z - e.z2) < 2) shake(0.5);
        break;
      }
      case 'GRAB': {
        fx.sprite({ tex: 'star_01', color: 0xff9a7a, pos: { x: e.x2, y: 1.6, z: e.z2 }, life: 0.35, size: 2, size1: 0.6 });
        if (e.owner === localId) shake(0.25);
        break;
      }
      case 'TITAN_THROW': {
        const a = new THREE.Vector3(e.x, e.y1 || 3, e.z);
        const b = new THREE.Vector3(e.x2, e.y2 || 0.5, e.z2);
        this.w.ribbon(a, b, 0xffd0b0, 0.5, 0.45, 1, 'tail');
        if (e.owner === localId) shake(0.4);
        break;
      }
      case 'THORNS': {
        // Phản đòn: orange spikes fly back at the attacker.
        const a = new THREE.Vector3(e.x, 1, e.z);
        const b = new THREE.Vector3(e.x2, 1, e.z2);
        this.w.tracer(a, b, 0xff8a3a, 30, 0.8, 0.1);
        fx.sparks(a, 0xff8a3a, 5, 3);
        break;
      }
      case 'UNDYING': {
        // Bất khuất: a red flare as it gets back up.
        const c = { x: e.x, y: 1, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xff2a4a, pos: c, life: 0.6, size: 1, size1: 4 });
        fx.decal('magic_01', 0xff2a4a, { x: e.x, y: 0.08, z: e.z }, 0, 0, 0.5, 3, 0.8, true, 0.8);
        for (let k = 0; k < 8; k++) fx.sprite({ tex: 'flame_01', color: 0xff4a5a, pos: { x: e.x + (Math.random() - 0.5), y: 0.3, z: e.z + (Math.random() - 0.5) }, vel: { x: 0, y: 3, z: 0 }, life: 0.6, size: 0.6, size1: 0.1 });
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
      case 'KING': {
        // Vua Vũ Khí: a golden flash where the copy strikes from.
        const at = { x: e.x, y: (e.y1 || 0) + 1.2, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xffd23f, pos: at, life: 0.2, size: 1.1, size1: 0.2 });
        fx.sparks(at, 0xffe9a0, 4, 2.5);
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
    this.orbitMat.dispose();
    this.bubbleGeo.dispose();
    this.bubbleMat.dispose();
    this.chunkGeo.dispose();
    this.chunkMat.dispose();
  }
}
