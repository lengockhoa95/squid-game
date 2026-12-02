import * as THREE from 'three';
import { LEAP_TIER, NINJA_TIER, isWeaponId, type WeaponId } from '@sp/shared';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { GATE_COLOR } from './MysticFx.ts';

const SWORDS = new Set<WeaponId>(['SWORD', 'KATANA', 'LONGSWORD']);
const GUNS = new Set<WeaponId>(['GUN', 'SHOTGUN', 'CROSSBOW', 'MINIGUN', 'LASER', 'FROSTER', 'STAFF']);
const SWORD_COLOR = 0xbfe8ff;
/** Running this fast (m/s) leaves trails. */
const RUN_FAST = 5;

interface Track {
  x: number;
  y: number;
  z: number;
  airJumps: number;
  trailAt: number;
  dustAt: number;
  init: boolean;
}

/**
 * Chạy / nhảy theo vũ khí: swords leave a sword-energy trail and spin a ring on the double jump,
 * Bát Môn kicks up dust and a gate-coloured streak (and leaps), guns fire a recoil shot down,
 * the other weapons push off with a gust.
 */
export class MoveFx {
  private readonly fx: Particles;
  private readonly w: WeaponFx;
  private readonly tracks = new Map<string, Track>();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor(fx: Particles, weapons: WeaponFx) {
    this.fx = fx;
    this.w = weapons;
  }

  /** One frame for one character: where it is now, its weapon, open gates, mid-air jumps used. */
  step(id: string, pos: THREE.Vector3, dt: number, weapon: string, tier: number, gate: number, airJumps: number, riding: boolean): void {
    let tr = this.tracks.get(id);
    if (!tr) {
      tr = { x: pos.x, y: pos.y, z: pos.z, airJumps, trailAt: 0, dustAt: 0, init: false };
      this.tracks.set(id, tr);
    }
    const w = isWeaponId(weapon) ? weapon : null;
    const vx = (pos.x - tr.x) / Math.max(dt, 1e-3);
    const vz = (pos.z - tr.z) / Math.max(dt, 1e-3);
    const vy = (pos.y - tr.y) / Math.max(dt, 1e-3);
    const speed = Math.hypot(vx, vz);
    const teleport = speed > 40;
    if (tr.init && !riding && !teleport && w) {
      if (airJumps > tr.airJumps) this.jump(pos, w, tier, gate, Math.atan2(vx, vz));
      if (speed > RUN_FAST && Math.abs(vy) < 1.5) this.run(tr, pos, w, tier, gate);
    }
    tr.init = true;
    tr.x = pos.x;
    tr.y = pos.y;
    tr.z = pos.z;
    tr.airJumps = airJumps;
  }

  /** Characters no longer in the match. */
  forget(keep: (id: string) => boolean): void {
    for (const id of this.tracks.keys()) if (!keep(id)) this.tracks.delete(id);
  }

  private run(tr: Track, pos: THREE.Vector3, w: WeaponId, tier: number, gate: number): void {
    const now = performance.now() / 1000;
    if (SWORDS.has(w) && now >= tr.trailAt) {
      // A thin sword-energy streak behind, at hip height.
      tr.trailAt = now + 0.05;
      this.a.set(tr.x, tr.y + 0.75, tr.z);
      this.b.set(pos.x, pos.y + 0.75, pos.z);
      this.w.ribbon(this.a, this.b, SWORD_COLOR, 0.22, 0.3, 0.2, 'tail');
      if (Math.random() < 0.3) this.fx.sprite({ tex: 'spark_01', color: SWORD_COLOR, pos: { x: pos.x, y: pos.y + 0.4 + Math.random() * 0.8, z: pos.z }, life: 0.3, size: 0.25, size1: 0.05 });
    }
    if (w === 'BATMON' && tier >= NINJA_TIER) {
      // (No streak behind the runner: the afterimages do that — see AfterImages.)
      if (now >= tr.dustAt) {
        // Each stride kicks the ground.
        tr.dustAt = now + Math.max(0.08, 0.16 - gate * 0.01);
        this.fx.sprite({ tex: 'smoke_01', color: 0x9a8a7a, pos: { x: pos.x, y: pos.y + 0.15, z: pos.z }, vel: { x: (Math.random() - 0.5) * 1.5, y: 0.8, z: (Math.random() - 0.5) * 1.5 }, life: 0.45, size: 0.5, size1: 1.3, additive: false, opacity: 0.55, spin: 2 });
      }
    }
  }

  private jump(pos: THREE.Vector3, w: WeaponId, tier: number, gate: number, yaw: number): void {
    const fx = this.fx;
    const feet = { x: pos.x, y: pos.y, z: pos.z };
    if (SWORDS.has(w)) {
      // A full ring of sword energy spun around the body.
      const at = { x: pos.x, y: pos.y + 0.8, z: pos.z };
      const c = new THREE.Color(SWORD_COLOR);
      this.w.crescent(at, yaw, 1.3, 0.35, Math.PI, 0, c, 0.12, 0.3, false);
      this.w.crescent(at, yaw + Math.PI, 1.1, 0.3, Math.PI, 0.2, c, 0.1, 0.28, true, 0.04);
      fx.sparks({ x: pos.x, y: pos.y + 0.8, z: pos.z }, SWORD_COLOR, 8, 5);
      return;
    }
    if (GUNS.has(w)) {
      // Recoil shot fired straight down: muzzle flash, tracer(s) into the ground, smoke ring.
      const shotgun = w === 'SHOTGUN';
      const from = new THREE.Vector3(pos.x, pos.y + 0.3, pos.z);
      for (let k = 0; k < (shotgun ? 5 : 1); k++) {
        const to = new THREE.Vector3(pos.x + (shotgun ? (Math.random() - 0.5) * 1.6 : 0), pos.y - 1.2, pos.z + (shotgun ? (Math.random() - 0.5) * 1.6 : 0));
        this.w.tracer(from, to, 0xffd080, 60, 0.8, shotgun ? 0.1 : 0.14, () => fx.sparks(to, 0xffc060, 4, 3));
      }
      fx.sprite({ tex: 'light_01', color: 0xffc060, pos: feet, life: 0.15, size: shotgun ? 2.2 : 1.4, size1: 0.3 });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        fx.sprite({ tex: 'smoke_01', color: 0x8a8a8a, pos: feet, vel: { x: Math.sin(a) * 3, y: -0.5, z: Math.cos(a) * 3 }, life: 0.5, size: 0.5, size1: shotgun ? 1.6 : 1.1, additive: false, opacity: 0.5, spin: 2 });
      }
      return;
    }
    if (w === 'BATMON') {
      const color = GATE_COLOR[Math.max(2, Math.min(gate, GATE_COLOR.length - 1))]!;
      const big = tier >= LEAP_TIER;
      fx.decal('circle_01', color, { x: pos.x, y: pos.y - 0.3, z: pos.z }, 0, 0, 0.5, big ? 4 : 2.4, 0.35, true, 0.8);
      fx.sprite({ tex: 'light_01', color, pos: feet, life: 0.25, size: big ? 3 : 1.8, size1: 0.4 });
      fx.smoke(feet, big ? 1.4 : 0.9, big ? 6 : 3);
      // The second jump kicks off thin air: a white ring of pressure under the feet, a ring of vapour
      // blown outwards and little whirls, bigger with every gate.
      const r = 1 + gate * 0.12;
      fx.decal('circle_01', 0xffffff, { x: pos.x, y: pos.y + 0.02, z: pos.z }, 0, 0, 0.3, 2.4 * r, 0.3, true, 0.9);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + Math.random() * 0.3;
        fx.sprite({ tex: 'smoke_01', color: 0xf4f8ff, pos: { x: pos.x, y: pos.y + 0.1, z: pos.z }, vel: { x: Math.sin(a) * 4.5 * r, y: -0.4, z: Math.cos(a) * 4.5 * r }, life: 0.4, size: 0.4, size1: 1.4 * r, additive: false, opacity: 0.6 });
      }
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        fx.sprite({ tex: 'twirl_01', color: 0xffffff, pos: { x: pos.x, y: pos.y + 0.05, z: pos.z }, vel: { x: Math.sin(a) * 2, y: -1.2, z: Math.cos(a) * 2 }, life: 0.3, size: 0.5, size1: 1.1 * r, spin: 8, opacity: 0.8 });
      }
      if (gate >= 6) fx.bolt({ x: pos.x, y: pos.y - 0.1, z: pos.z }, color, 1.6); // (a crack of lightning at the heels)
      return;
    }
    // Everything else: a gust pushing you farther.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      fx.sprite({ tex: 'twirl_01', color: 0xe0fff0, pos: feet, vel: { x: Math.sin(a) * 2.5, y: -0.3, z: Math.cos(a) * 2.5 }, life: 0.35, size: 0.6, size1: 1.2, spin: 6, additive: false, opacity: 0.7 });
    }
  }
}
