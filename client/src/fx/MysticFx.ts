import * as THREE from 'three';
import type { ElementEffect } from '@sp/shared/schema';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';
import { createWeaponModel } from '../player/characters.ts';
import { dotTexture } from './WeaponFx.ts';
import { FLYSWORD_FX, GATES_FX, SEAL_FX, SHURIKEN_FX } from '@sp/shared';
import { shurikenGeometry, shurikenMaterial } from '../player/shurikenGeo.ts';
import type { IdleFist } from './EnergyFist.ts';

const KINDS = new Set(['FLYSWORD', 'SWORD_RAIN', 'SEAL', 'SHURI', 'SHURI2', 'SHURI3', 'SHURI_BURST', 'FUMA', 'SHURI_RAIN', 'QUYEN', 'GATE', 'PUNCH', 'GIANT_SWORD', 'SKY_SWORD', 'AVATAR_STRIKE']);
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
  /** Bát Môn: the column of khí round each player with open gates (two turning shells). */
  private readonly pillars = new Map<string, THREE.Group>();
  private readonly pillarGeo = new THREE.CylinderGeometry(1.35, 0.85, 1, 28, 1, true).translate(0, 0.5, 0);
  private readonly pillarTex = pillarTexture();
  private readonly pillarFade = fadeTexture();
  /** Whose screen this is (Tử môn tints it). */
  localId = '';
  private screenTu = false;
  /** Bát Môn (Truyền thuyết+): the two fists floating at a player's sides; `next` is the one that punches next. */
  private readonly hovers = new Map<string, { fists: IdleFist[]; pos: THREE.Vector3[]; lunge: [number, number]; next: number; idle: number }>();
  /** Where the owner is drawn (swords fly from the back and come back to it). */
  actorPos: (id: string) => THREE.Vector3 | null = () => null;
  /** Pháp Tướng: attack size for a player (1 = normal), see ElementEffectsView.giant. */
  giant: (owner: string) => number = () => 1;
  /** Thủ Thành monsters (stars stick in them and ride along). */
  monsters: () => ArrayLike<{ id: number; x: number; y: number; z: number; state: string }> = () => [];
  /** Stars stuck in monsters (follow them) or in the ground (fade out). */
  private readonly stuck: Array<{ obj: THREE.Object3D; mon: number; off: THREE.Vector3; until: number; t: number }> = [];
  private readonly ghostMats = [0.32, 0.18, 0.09].map((o) => new THREE.MeshBasicMaterial({ color: 0x8a9ac0, transparent: true, opacity: o, depthWrite: false }));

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
      case 'SKY_SWORD': {
        // Vạn Kiếm Quy Tông: the fan flies up and meets high over the aim, becomes one giant sword,
        // which comes down point first — slowly, then crashing — and stands in the ground a moment.
        const owner = this.actorPos(e.owner);
        const floor = owner?.y ?? 0;
        const at = new THREE.Vector3(e.x2, floor, e.z2);
        const meet = new THREE.Vector3(e.x2, floor + 22, e.z2);
        const gather = 0.3;
        const fall = FLYSWORD_FX.mergeFall;
        const r = e.y2 || 3.5;
        const glowMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xeafaff, transparent: true, opacity: 0.95, depthWrite: false });
        // The fan: each sword shoots up from behind you to the meeting point.
        const n = Math.max(3, Math.round(e.y1) || 6);
        for (let k = 0; k < n; k++) {
          const sw = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
          if (!sw) break;
          sw.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.material = glowMat;
          });
          sw.scale.setScalar(3.2);
          const h = new THREE.Group();
          h.add(sw);
          sw.rotation.x = Math.PI / 2;
          const a = (k / n) * Math.PI * 2;
          const from = new THREE.Vector3(e.x + Math.cos(a) * 0.8, floor + 2, e.z + Math.sin(a) * 0.8);
          const mid = new THREE.Vector3((from.x + meet.x) / 2 + Math.cos(a) * 4, floor + 14, (from.z + meet.z) / 2 + Math.sin(a) * 4);
          const prev = from.clone();
          fx.custom(h, gather, (f) => {
            const u = 1 - f;
            // A curved flight (quadratic) that fans out and closes in.
            const p = new THREE.Vector3().copy(from).multiplyScalar(u * u).addScaledVector(mid, 2 * u * f).addScaledVector(meet, f * f);
            h.position.copy(p);
            h.lookAt(p.clone().add(p.clone().sub(prev)));
            prev.copy(p);
          });
          this.w.ribbon(from, meet, 0x9fe8ff, 0.25, gather + 0.1, 0.2, 'tail');
        }
        // The giant sword.
        const giant = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
        if (!giant) break;
        const glow = giant.clone();
        giant.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.material = coreMat;
        });
        glow.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.material = glowMat;
        });
        const len = 16;
        const sc = len / 0.7;
        giant.scale.setScalar(sc);
        glow.scale.setScalar(sc * 1.06);
        giant.rotation.x = Math.PI; // point down
        glow.rotation.x = Math.PI;
        const holder = new THREE.Group();
        holder.add(glow, giant);
        holder.visible = false;
        // Where it will land: a ring closing in.
        fx.decal('circle_01', 0x9fe8ff, { x: at.x, y: floor + 0.08, z: at.z }, 0, 0, r * 2.6, r * 0.8, gather + fall, false, 0.8);
        fx.decal('magic_01', 0x9fe8ff, { x: at.x, y: floor + 0.1, z: at.z }, 0, 0, r * 0.5, r * 2, gather + fall, true, 0.6);
        let landed = false;
        const total = gather + fall + 0.6;
        fx.custom(holder, total, (_f, dt, age) => {
          if (age < gather) return;
          if (!holder.visible) {
            holder.visible = true;
            fx.sprite({ tex: 'star_01', color: 0xffffff, pos: meet, life: 0.35, size: 3, size1: 12, spin: 3 });
            fx.sprite({ tex: 'light_01', color: 0x9fe8ff, pos: meet, life: 0.4, size: 6, size1: 16 });
          }
          const g = Math.min(1, (age - gather) / (fall - gather));
          // The tip comes down from the meeting point to a little under the ground.
          const tipY = meet.y + 1 - (meet.y + 1 - (floor - 1.2)) * (g * g * g * 0.7 + g * 0.3);
          holder.position.set(at.x, tipY + len, at.z);
          holder.rotation.y += dt * (landed ? 0 : 1.5);
          if (!landed) {
            // Light streaming off the blade as it falls.
            if (Math.random() < dt * 40) {
              const a = Math.random() * Math.PI * 2;
              const y = tipY + Math.random() * len;
              const p0 = new THREE.Vector3(at.x + Math.cos(a) * 0.8, y, at.z + Math.sin(a) * 0.8);
              this.w.ribbon(p0.clone().add(new THREE.Vector3(0, 4, 0)), p0, 0x9fe8ff, 0.12, 0.25, 0.1, 'tail');
            }
          }
          if (!landed && g >= 1) {
            landed = true;
            this.w.fist.impact(new THREE.Vector3(at.x, floor + 1, at.z), 0x9fe8ff, r * 0.9, 2);
            fx.decal('circle_01', 0xffffff, { x: at.x, y: floor + 0.1, z: at.z }, 0, 0, r, r * 4, 0.5, true, 0.9);
            shake(e.owner === localId ? 0.6 : 0.2);
          }
          if (landed) {
            const o = Math.max(0, 1 - (age - gather - fall) / 0.6);
            coreMat.opacity = 0.95 * o;
            glowMat.opacity = 0.85 * o;
          }
        }, () => {
          coreMat.dispose();
          glowMat.dispose();
        });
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
        // Quyền ảnh: a fist of khí flies down the line like a comet (gate 8: a huge one).
        // y1 = gate + the aim angle in the fraction (see Logic.eightGates).
        const gate = Math.floor(e.y1 + 1e-4);
        const aim = (e.y1 - gate) * 2.7 - 1.2;
        const huge = gate >= 9; // 9 = the sky fist of Tử môn (8 is an ordinary punch at the last gate)
        const owner = this.actorPos(e.owner);
        // Inside Pháp Tướng the giant fists come from the giant (higher, bigger).
        const gq = this.giant(e.owner);
        const y = (owner?.y ?? 0) + (huge ? 1.6 : 1) * gq;
        let from = new THREE.Vector3(e.x, y, e.z);
        let to = new THREE.Vector3(e.x2, Math.max((owner?.y ?? 0) + 1, y - (gq - 1) * 0.8), e.z2);
        // Truyền thuyết (the wide line, y2): the punch leaves the left / right floating fist in turn, and flies far.
        const legend = !huge && e.y2 > GATES_FX.fistWidth + 0.1;
        let life = 0.3;
        if (legend) {
          const h = this.hovers.get(e.owner);
          const dx = e.x2 - e.x;
          const dz = e.z2 - e.z;
          const d = Math.hypot(dx, dz) || 1;
          if (h) {
            const k = h.next;
            h.next = k ^ 1;
            h.lunge[k] = 1;
            from = h.pos[k]!.clone();
          }
          from.x += (dx / d) * 0.8;
          from.z += (dz / d) * 0.8;
          to = new THREE.Vector3(e.x2, from.y, e.z2);
        }
        // The fist flies along the aim: up at the bats and the dragon, or down.
        if (!huge) to.y += Math.tan(aim) * Math.hypot(to.x - from.x, to.z - from.z);
        if (legend) life = Math.min(0.55, 0.2 + from.distanceTo(to) / 60);
        if (huge) {
          // Tử môn: a giant golden fist comes down out of the sky on the spot.
          const ground = new THREE.Vector3(e.x2, owner?.y ?? 0, e.z2);
          this.w.fist.drop(ground, 0xffc23f, (e.y2 || 4.5) * 1.2 * (gq > 1 ? 1.4 : 1), GATES_FX.finalFall, e.owner === localId);
          break;
        }
        // Truyền thuyết (wider line, y2) throws a bigger fist with every punch, gate or not.
        const size = (1.5 + gate * 0.12) * (legend ? 1.7 : 1) * (gq > 1 ? 1.5 : 1);
        this.w.fist.fly(from, to, GATE_COLOR[Math.min(8, Math.max(legend ? 2 : 0, gate))]!, size, life, 2, 1);
        if (e.owner === localId) shake(0.08);
        break;
      }
      case 'SWORD_RAIN': {
        // Kiếm Trận: a ring of swords drops from the sky around the spot.
        const r = e.y2 || 3.5;
        const fall = FLYSWORD_FX.rainFall;
        fx.decal('magic_01', 0x9fd8ff, { x: e.x, y: 0.08, z: e.z }, 0, 0, r * 2, r * 2.4, fall + 0.4, true, 0.8);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const to = new THREE.Vector3(e.x + Math.cos(a) * r * 0.8, 0.3, e.z + Math.sin(a) * r * 0.8);
          const from = to.clone().add(new THREE.Vector3(0, 18, 0));
          const sword = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
          if (!sword) continue;
          sword.scale.setScalar(3);
          sword.rotation.x = Math.PI; // point down
          const delay = k * 0.03;
          const holder = new THREE.Group();
          holder.add(sword);
          holder.position.copy(from);
          fx.custom(holder, fall + delay + 0.4, (_f, _dt, age) => {
            const f = Math.min(1, Math.max(0, (age - delay) / fall));
            holder.position.lerpVectors(from, to, f * f);
            if (f >= 1 && age < fall + delay + 0.03) fx.sparks(to, 0xbfe8ff, 3, 3);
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
        const fall = SEAL_FX.fall;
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
      case 'SHURI2':
      case 'SHURI3':
        this.flyStar(e, e.owner === localId);
        break;
      case 'SHURI_BURST':
        this.baoPhu(e.x, e.y1, e.z, e.y2 || SHURIKEN_FX.burstR, e.owner === localId);
        break;
      case 'FUMA':
        this.fumaStar(e, e.owner === localId);
        break;
      case 'SHURI_RAIN':
        this.starRain(e.x, e.y1, e.z, e.y2 || SHURIKEN_FX.rainR, e.owner === localId);
        break;
    }
  }

  // --- Phi Tiêu Phân Ảnh -------------------------------------------------------------------------

  /** A thick spinning star mesh lying (almost) flat, `size` m across. */
  private starMesh(size: number): THREE.Object3D {
    const spin = new THREE.Group();
    const m = new THREE.Mesh(shurikenGeometry(), shurikenMaterial());
    m.rotation.x = -Math.PI / 2 + 0.2;
    m.scale.setScalar(size);
    spin.add(m);
    return spin;
  }

  /**
   * One star of a throw: leaves after its parents got there (SHURI2 / SHURI3), flies a curve at
   * SHURIKEN_FX.speed (the hit lands on arrival, server side), ghost images trailing; sticks in what
   * it hits.
   */
  private flyStar(e: ElementEffect, local: boolean): void {
    const fx = this.fx;
    const level = e.kind === 'SHURI' ? 0 : e.kind === 'SHURI2' ? 1 : 2;
    const from = new THREE.Vector3(e.x, (e.y1 || 1) + (level === 0 ? (this.giant(e.owner) - 1) * 1.1 : 0), e.z);
    const to = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
    const len = Math.max(0.3, from.distanceTo(to));
    // Bend: sideways, alternating with the effect id, more on long throws.
    const side = e.id % 2 ? 1 : -1;
    const dir = to.clone().sub(from);
    const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(side * Math.min(2.2, len * 0.2));
    const ctrl = from.clone().add(to).multiplyScalar(0.5).add(perp).add(new THREE.Vector3(0, Math.min(1, len * 0.05), 0));
    const life = (len * 1.04) / SHURIKEN_FX.speed;
    const delay = (level * SHURIKEN_FX.splitAt) / SHURIKEN_FX.speed;
    const size = level === 0 ? 0.5 : 0.38;
    const star = this.starMesh(size);
    const ghosts = (level === 0 ? [0, 1, 2] : [0]).map((k) => {
      const g = new THREE.Mesh(shurikenGeometry(), this.ghostMats[k]!);
      g.rotation.x = -Math.PI / 2 + 0.2;
      g.scale.setScalar(size * (1 - k * 0.08));
      g.visible = false;
      return g;
    });
    const group = new THREE.Group();
    group.add(star, ...ghosts);
    star.visible = delay === 0;
    const at = (f: number, out: THREE.Vector3) => {
      const u = 1 - f;
      return out.set(
        u * u * from.x + 2 * u * f * ctrl.x + f * f * to.x,
        u * u * from.y + 2 * u * f * ctrl.y + f * f * to.y,
        u * u * from.z + 2 * u * f * ctrl.z + f * f * to.z,
      );
    };
    if (level === 0) {
      // A puff of smoke from the throwing hand.
      fx.sprite({ tex: 'smoke_01', color: 0xc8ccd8, pos: from, vel: { x: dir.x / len, y: 0.6, z: dir.z / len }, life: 0.45, size: 0.4, size1: 1.1, additive: false, opacity: 0.45, spin: 2 });
    }
    let landed = false;
    fx.custom(group, life + delay + 0.02, (_f, dt, age) => {
      if (age < delay) return;
      const f = Math.min(1, (age - delay) / life);
      star.visible = true;
      at(f, star.position);
      star.rotation.y += dt * 16;
      ghosts.forEach((g, k) => {
        const gf = f - (k + 1) * 0.045;
        g.visible = gf > 0;
        if (gf > 0) at(gf, g.position);
        g.rotation.y = star.rotation.y - (k + 1) * 0.5;
      });
      if (f >= 1 && !landed) {
        landed = true;
        this.land(to, size, local && level === 0);
        return false;
      }
    });
  }

  /** A star arrives: stuck in the nearest monster, or in the ground; sparks off a wall. */
  private land(p: THREE.Vector3, size: number, local: boolean): void {
    const fx = this.fx;
    fx.sparks(p, 0xdfe6f0, 4, 3);
    let best: { id: number; x: number; y: number; z: number } | null = null;
    let bd = 1.8;
    const list = this.monsters();
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (m.state === 'DIE') continue;
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    const obj = new THREE.Mesh(shurikenGeometry(), shurikenMaterial());
    obj.scale.setScalar(size * 0.75);
    if (best) {
      // Stuck in its side, facing the thrower-ish, tilted at random.
      const off = new THREE.Vector3(p.x - best.x, Math.max(0.4, Math.min(2.2, p.y - best.y)), p.z - best.z);
      if (off.x * off.x + off.z * off.z > 0.36) off.setX(off.x * 0.6).setZ(off.z * 0.6);
      obj.rotation.set(Math.random() * 0.8 - 0.4, Math.atan2(off.x, off.z), Math.random() * Math.PI);
      this.addStuck(obj, best.id, off, SHURIKEN_FX.markLife);
      if (local) fx.sprite({ tex: 'star_01', color: 0xffffff, pos: p, life: 0.15, size: 0.8, size1: 0.2 });
    } else if (p.y < 0.8) {
      // Half buried in the ground.
      obj.position.set(p.x, Math.max(0.05, p.y * 0.3) + 0.08, p.z);
      obj.rotation.set(Math.random() * 0.6 - 1.1, Math.random() * Math.PI * 2, 0);
      this.addStuck(obj, -1, new THREE.Vector3(), 2.5);
      fx.sprite({ tex: 'smoke_01', color: 0xa89a80, pos: p, life: 0.4, size: 0.3, size1: 0.8, additive: false, opacity: 0.4 });
    }
  }

  private addStuck(obj: THREE.Object3D, mon: number, off: THREE.Vector3, life: number): void {
    if (this.stuck.length >= 60) this.dropStuck(0);
    this.fx.root.add(obj);
    this.stuck.push({ obj, mon, off, until: life, t: 0 });
    this.placeStuck(this.stuck.at(-1)!, 1);
  }

  private dropStuck(i: number): void {
    this.stuck[i]!.obj.removeFromParent();
    this.stuck.splice(i, 1);
  }

  private placeStuck(s: { obj: THREE.Object3D; mon: number; off: THREE.Vector3 }, k: number): boolean {
    if (s.mon < 0) return true;
    const list = this.monsters();
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (m.id !== s.mon) continue;
      if (m.state === 'DIE') return false;
      const o = s.obj.position;
      o.x += (m.x + s.off.x - o.x) * k;
      o.y += (m.y + s.off.y - o.y) * k;
      o.z += (m.z + s.off.z - o.z) * k;
      return true;
    }
    return false;
  }

  /** Bạo Phù: the stuck stars' talismans go off — paper scraps, a flash, smoke. */
  private baoPhu(x: number, y: number, z: number, r: number, local: boolean): void {
    const fx = this.fx;
    const c = { x, y: y + 0.9, z };
    fx.sprite({ tex: 'light_01', color: 0xffb040, pos: c, life: 0.3, size: r * 2.4, size1: r * 0.8 });
    fx.sprite({ tex: 'star_01', color: 0xfff0c0, pos: c, life: 0.2, size: 0.5, size1: r * 1.4, spin: 5 });
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const sp = 2 + Math.random() * 3;
      fx.sprite({ tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff6a2f : 0xffc23f, pos: c, vel: { x: Math.cos(a) * sp, y: 1 + Math.random() * 2, z: Math.sin(a) * sp }, life: 0.4, size: 0.6, size1: 1.4, spin: 3 });
    }
    // Scraps of the talisman paper.
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * Math.PI * 2;
      fx.sprite({ tex: 'spark_01', color: k % 2 ? 0xfff2b0 : 0xd8382a, pos: c, vel: { x: Math.cos(a) * 3, y: 2 + Math.random() * 3, z: Math.sin(a) * 3 }, gravity: 5, life: 0.9, size: 0.3, size1: 0.2, spin: 6 });
    }
    fx.smoke(c, r * 0.8, 4);
    fx.decal('scorch_01', 0x2a1a10, { x, y: 0.05, z }, Math.random() * 6, 0, r * 0.8, r, 1.4, false, 0.6);
    fx.decal('circle_01', 0xffa040, { x, y: 0.1, z }, 0, 0, 0.4, r * 2.2, 0.35);
    // Its stars are spent.
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      const s = this.stuck[i]!;
      if (s.mon >= 0 && Math.hypot(s.obj.position.x - x, s.obj.position.z - z) < 1.8) this.dropStuck(i);
    }
    if (local) shake(0.08);
  }

  /** Phong Ma Thủ Lý Kiếm: a giant four-blade star out to (x2, z2) and back to its thrower. */
  private fumaStar(e: ElementEffect, local: boolean): void {
    const fx = this.fx;
    const from = new THREE.Vector3(e.x, e.y1 || 1, e.z);
    const far = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
    const star = this.starMesh(2.1);
    star.position.copy(from);
    const out = from.distanceTo(far) / SHURIKEN_FX.fumaSpeed;
    const back = new THREE.Vector3();
    const ghosts = [0, 1].map((k) => {
      const g = new THREE.Mesh(shurikenGeometry(), this.ghostMats[k]!);
      g.rotation.x = -Math.PI / 2 + 0.2;
      g.scale.setScalar(2.1);
      return g;
    });
    const group = new THREE.Group();
    group.add(star, ...ghosts);
    const trail: THREE.Vector3[] = [];
    fx.sprite({ tex: 'twirl_01', color: 0xdfe6f0, pos: from, life: 0.4, size: 1, size1: 3.5, spin: 8, opacity: 0.6, additive: false });
    if (local) shake(0.1);
    fx.custom(group, out * 3 + 0.1, (_f, dt, age) => {
      if (age <= out) star.position.lerpVectors(from, far, age / out);
      else {
        const me = this.actorPos(e.owner);
        back.copy(me ?? from);
        back.y += 1;
        const d = back.distanceTo(star.position);
        const step = SHURIKEN_FX.fumaSpeed * dt;
        if (d <= step) return false;
        star.position.addScaledVector(back.sub(star.position).normalize(), step);
      }
      star.rotation.y += dt * 18;
      trail.unshift(star.position.clone());
      if (trail.length > 8) trail.pop();
      ghosts.forEach((g, k) => {
        const p = trail[(k + 1) * 3];
        g.visible = !!p;
        if (p) g.position.copy(p);
        g.rotation.y = star.rotation.y - (k + 1) * 0.4;
      });
      // Wind and dust it whips up.
      if (Math.random() < dt * 30) {
        const a = Math.random() * Math.PI * 2;
        fx.sprite({ tex: 'twirl_01', color: 0xe8ecf4, pos: star.position, vel: { x: Math.cos(a) * 2, y: 0.5, z: Math.sin(a) * 2 }, life: 0.3, size: 1.4, size1: 0.4, spin: 10, opacity: 0.45, additive: false });
      }
      if (Math.random() < dt * 12) fx.sprite({ tex: 'smoke_01', color: 0xa89a80, pos: { x: star.position.x, y: 0.2, z: star.position.z }, vel: { x: 0, y: 0.6, z: 0 }, life: 0.6, size: 0.8, size1: 1.8, additive: false, opacity: 0.35 });
    });
  }

  /** Vạn Ảnh Phi Tiêu: from up in the air a ring of stars rains down around (x, z). */
  private starRain(x: number, y: number, z: number, r: number, local: boolean): void {
    const fx = this.fx;
    const top = new THREE.Vector3(x, y + 0.3, z);
    fx.sprite({ tex: 'smoke_01', color: 0x2a2a34, pos: top, life: 0.5, size: 1, size1: 3, additive: false, opacity: 0.6, spin: 2 });
    fx.decal('circle_01', 0xdfe6f0, { x, y: 0.1, z }, 0, 0, r * 0.3, r * 2.1, SHURIKEN_FX.rainFall);
    const N = SHURIKEN_FX.rainCount;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2 + Math.random() * 0.2;
      const d = r * (0.35 + Math.random() * 0.6);
      const to = new THREE.Vector3(x + Math.cos(a) * d, 0.1, z + Math.sin(a) * d);
      const star = this.starMesh(0.55);
      const sky = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 16, (Math.random() - 0.5) * 3));
      star.position.copy(sky);
      const life = SHURIKEN_FX.rainFall * (0.92 + Math.random() * 0.08);
      fx.custom(star, life, (f, dt) => {
        star.position.lerpVectors(sky, to, f);
        star.rotation.y += dt * 20;
        if (f >= 0.99) {
          fx.sparks(to, 0xdfe6f0, 4, 3);
          fx.sprite({ tex: 'smoke_01', color: 0xa89a80, pos: to, life: 0.5, size: 0.4, size1: 1.2, additive: false, opacity: 0.45 });
          const stuck = new THREE.Mesh(shurikenGeometry(), shurikenMaterial());
          stuck.scale.setScalar(0.42);
          stuck.position.copy(to).setY(0.12);
          stuck.rotation.set(-1.1 + Math.random() * 0.4, Math.random() * Math.PI * 2, 0);
          this.addStuck(stuck, -1, new THREE.Vector3(), 1.8);
          return false;
        }
      });
    }
    if (local) shake(0.18);
  }

  /** Bát Môn from Truyền thuyết: two fists of khí float at the sides (call every frame; `on` false puts them away). */
  gateFists(id: string, pos: THREE.Vector3, yaw: number, on: boolean): void {
    let h = this.hovers.get(id);
    if (!on) {
      if (h) this.dropHover(id);
      return;
    }
    if (!h) {
      const fists = [this.w.fist.idle(0xffd23f), this.w.fist.idle(0xffd23f)];
      for (const f of fists) this.fx.root.add(f.holder);
      h = { fists, pos: [new THREE.Vector3(), new THREE.Vector3()], lunge: [0, 0], next: 0, idle: 0 };
      this.hovers.set(id, h);
    }
    h.idle = 0;
    const gate = this.gates.get(id) ?? 0;
    const color = gate > 0 ? GATE_COLOR[Math.min(8, Math.max(2, gate))]! : 0xffd23f;
    const gq = this.giant(id);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? 1 : -1; // 0 = the right fist, 1 = the left
      const lunge = h.lunge[k]!;
      const bob = Math.sin(this.auraT * 2.4 + k * 2.1) * 0.07;
      const fwd = (0.25 + lunge * 1.6) * gq;
      h.pos[k]!.set(pos.x - Math.cos(yaw) * side * 1.05 * gq + fx * fwd, pos.y + (1.25 + bob) * gq, pos.z + Math.sin(yaw) * side * 1.05 * gq + fz * fwd);
      const f = h.fists[k]!;
      f.holder.position.copy(h.pos[k]!);
      f.holder.rotation.set(0, yaw, 0);
      // The fist model is a left hand (thumb on the inside): mirror it for the right one.
      const sc = (0.55 + lunge * 0.25) * gq;
      f.holder.scale.set(k === 0 ? -sc : sc, sc, sc);
      f.setColor(color);
    }
  }

  private dropHover(id: string): void {
    const h = this.hovers.get(id);
    if (!h) return;
    for (const f of h.fists) {
      this.fx.root.remove(f.holder);
      f.dispose();
    }
    this.hovers.delete(id);
  }

  /** Tử môn: hair of flame, lines of speed rushing out from the body (and, on your own screen, a red haze — see styles.css). */
  private tuAura(p: THREE.Vector3, dt: number, gs: number): void {
    const n = Math.min(4, Math.floor(dt * 45 + Math.random()));
    for (let k = 0; k < n; k++) {
      this.fx.sprite({
        tex: 'flame_01',
        color: Math.random() < 0.5 ? 0xff2a4a : 0xff8a9a,
        pos: { x: p.x + (Math.random() - 0.5) * 0.5 * gs, y: p.y + (1.55 + Math.random() * 0.4) * gs, z: p.z + (Math.random() - 0.5) * 0.5 * gs },
        vel: { x: (Math.random() - 0.5) * 1.2, y: 4 + Math.random() * 3, z: (Math.random() - 0.5) * 1.2 },
        life: 0.55,
        size: 0.45 * gs,
        size1: 1.1 * gs,
        opacity: 0.85,
        spin: 2,
      });
    }
    if (Math.random() < dt * 14) {
      const a = Math.random() * Math.PI * 2;
      const ls = Math.min(gs, 1.6); // (the lines stay a sensible size even inside Pháp Tướng)
      const r0 = (1.6 + Math.random()) * ls;
      const r1 = r0 + (3 + Math.random() * 4) * ls;
      const y = p.y + (0.3 + Math.random() * 2) * ls;
      const inner = new THREE.Vector3(p.x + Math.cos(a) * r0, y, p.z + Math.sin(a) * r0);
      const outer = new THREE.Vector3(p.x + Math.cos(a) * r1, y + (Math.random() - 0.5), p.z + Math.sin(a) * r1);
      this.w.ribbon(outer, inner, 0xffffff, 0.09 * ls, 0.18, 0.02, 'tail');
    }
  }

  /** Per frame: steam and light rising around players with open gates. */
  tick(dt: number): void {
    this.auraT += dt;
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      const st = this.stuck[i]!;
      st.t += dt;
      const alive = this.placeStuck(st, Math.min(1, dt * 14));
      if (!alive || st.t >= st.until) {
        this.dropStuck(i);
        continue;
      }
      // Ground stars sink away at the end.
      if (st.mon < 0 && st.until - st.t < 0.4) st.obj.scale.multiplyScalar(0.9);
    }
    // The floating fists of a player nobody has updated lately (gone, downed, changed weapon) go away.
    for (const [id, h] of this.hovers) {
      h.idle += dt;
      h.lunge[0] = Math.max(0, h.lunge[0] - dt * 5);
      h.lunge[1] = Math.max(0, h.lunge[1] - dt * 5);
      if (h.idle > 0.25) this.dropHover(id);
    }
    // Tử môn on your own screen: a red haze and speed lines round the edges.
    const tu = (this.gates.get(this.localId) ?? 0) >= 8;
    if (tu !== this.screenTu) {
      this.screenTu = tu;
      try {
        document.body.classList.toggle('gate8', tu);
      } catch {
        /* no DOM */
      }
    }
    for (const [id, g] of this.pillars) {
      if ((this.gates.get(id) ?? 0) >= 8) continue; // (the column is only for Tử môn)
      this.fx.root.remove(g);
      for (const c of g.children) ((c as THREE.Mesh).material as THREE.Material).dispose();
      this.pillars.delete(id);
    }
    for (const [id, level] of this.gates) {
      if (level < 8) continue; // the aura (column, steam, sparks) shows only at Tử môn
      const p = this.actorPos(id);
      if (!p) continue;
      const color = GATE_COLOR[level]!;
      // The column: wider and taller with every gate (gate 8 ≈ 4 m across at the foot, 10 m high).
      let pillar = this.pillars.get(id);
      if (!pillar) {
        pillar = new THREE.Group();
        for (let k = 0; k < 2; k++) {
          const tex = this.pillarTex;
          const mat = new THREE.MeshBasicMaterial({ map: tex, alphaMap: this.pillarFade, color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
          const shell = new THREE.Mesh(this.pillarGeo, mat);
          shell.userData.k = k;
          shell.renderOrder = 2;
          pillar.add(shell);
        }
        this.fx.root.add(pillar);
        this.pillars.set(id, pillar);
      }
      const gs = this.giant(id);
      const wide = (0.9 + level * 0.16) * gs;
      const tall = (3 + level * 0.9) * gs;
      pillar.position.set(p.x, p.y, p.z);
      for (const c of pillar.children) {
        const shell = c as THREE.Mesh;
        const k = shell.userData.k as number;
        const pulse = 1 + Math.sin(this.auraT * (7 + k * 3)) * 0.05;
        shell.scale.set(wide * (k ? 0.7 : 1) * pulse, tall * (k ? 0.85 : 1), wide * (k ? 0.7 : 1) * pulse);
        shell.rotation.y += dt * (k ? -5 : 3);
        const mat = shell.material as THREE.MeshBasicMaterial;
        mat.color.setHex(k ? 0xffffff : color);
        mat.opacity = Math.min(k ? 0.45 : 0.6 + level * 0.04, mat.opacity + dt * 2);
      }
      this.pillarTex.offset.y = -this.auraT * 0.8;
      // Khí rising round it: steam (gates 1–5), flame (6+), denser and wider with every gate.
      const n = Math.min(6, Math.floor(dt * (8 + level * 5) + Math.random()));
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const rr = wide * (0.5 + Math.random() * 0.6);
        this.fx.sprite({
          tex: level >= 6 ? 'flame_01' : 'smoke_01',
          color,
          pos: { x: p.x + Math.cos(a) * rr, y: p.y + 0.2 + Math.random() * 1.2, z: p.z + Math.sin(a) * rr },
          vel: { x: -Math.sin(a) * 1.5, y: 3 + level * 0.5, z: Math.cos(a) * 1.5 },
          life: 0.7,
          size: (0.5 + level * 0.08) * gs,
          size1: (1.2 + level * 0.15) * gs,
          opacity: 0.7,
        });
      }
      if (level >= 8) this.tuAura(p, dt, gs);
      // Sparks of light shooting up the column (gate 4+).
      if (level >= 4 && Math.random() < dt * level * 2) {
        const a = Math.random() * Math.PI * 2;
        this.fx.sprite({ tex: 'spark_01', color: 0xffffff, pos: { x: p.x + Math.cos(a) * wide * 0.6, y: p.y + 0.3, z: p.z + Math.sin(a) * wide * 0.6 }, vel: { x: 0, y: 8 + level, z: 0 }, life: 0.5, size: 0.35, size1: 0.1 });
      }
    }
  }

  dispose(): void {
    for (const id of [...this.hovers.keys()]) this.dropHover(id);
    try {
      document.body.classList.remove('gate8');
    } catch {
      /* no DOM */
    }
    for (const g of this.pillars.values()) {
      this.fx.root.remove(g);
      for (const c of g.children) ((c as THREE.Mesh).material as THREE.Material).dispose();
    }
    this.pillars.clear();
    this.pillarGeo.dispose();
    this.pillarTex.dispose();
    this.pillarFade.dispose();
    this.sealGeo.dispose();
    this.knobGeo.dispose();
    this.sealMat.dispose();
    this.jadeMat.dispose();
    this.starGeo.dispose();
    this.ringGeo.dispose();
    this.starMat.dispose();
    for (const m of this.ghostMats) m.dispose();
    for (let i = this.stuck.length - 1; i >= 0; i--) this.dropStuck(i);
  }
}

/** Bát Môn's column: soft vertical streaks of light (tiles up and down, so it can scroll). */
function pillarTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 128);
  for (let k = 0; k < 22; k++) {
    const x = Math.random() * 64;
    const w = 2 + Math.random() * 5;
    const len = 30 + Math.random() * 70;
    const y0 = Math.random() * 128;
    const a = 0.4 + Math.random() * 0.6;
    for (const y of [y0, y0 - 128]) {
      const grad = g.createLinearGradient(0, y, 0, y + len);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, `rgba(255,255,255,${a})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x, y, w, len);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/** Opaque at the foot, clear at the top (the column's alpha; does not scroll). */
function fadeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#000');
  grad.addColorStop(0.55, '#777');
  grad.addColorStop(1, '#fff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}
