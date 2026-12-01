import { MOUNT_SKILL_FX as FX, mountCooldown, MOUNT_SKILLS, isBoss, isMountId, mountLevelOf, type MonsterKind, type MountId } from '@sp/shared';
import type { ElementEffect } from '@sp/shared/schema';
import type { GamePlayer } from '../framework/types.ts';
import type { ClassMob, ClassOps } from './Classes.ts';

/** Mount-skill monsters can also be scared off (Tru Trăng). */
export interface MountMob extends ClassMob {
  fearUntil?: number;
  fearX?: number;
  fearZ?: number;
}

export type MountOps = Pick<ClassOps, 'ctx' | 'radius' | 'centerY' | 'damage' | 'weaponDamage' | 'dash'> & { alive(): MountMob[] };

interface Spirit {
  owner: GamePlayer;
  x: number;
  z: number;
  until: number;
  next: number;
  angle: number;
  power: number;
  e: ElementEffect | null;
}

interface Later {
  at: number;
  run(t: number): void;
}

/**
 * Chiêu thú: each mount's own skill, on its own cooldown, cast by itself when there is something
 * worth hitting (MOUNT_SKILLS.minTargets monsters in range, or a boss).
 */
export class CastleMounts {
  private readonly spirits: Spirit[] = [];
  private readonly later: Later[] = [];

  private readonly ops: MountOps;

  constructor(ops: MountOps) {
    this.ops = ops;
  }

  reset(): void {
    for (const s of this.spirits) if (s.e) s.e.until = 0;
    this.spirits.length = 0;
    this.later.length = 0;
  }

  /** Skill strength for a rider: level and weapon both count (late waves have tougher monsters). */
  private power(p: GamePlayer): number {
    const lvl = Math.max(1, mountLevelOf(p.state.mounts, p.state.mount));
    return (1 + FX.power * (lvl - 1)) * Math.max(1, this.ops.weaponDamage(p) / 3);
  }

  update(dt: number, t: number, riders: readonly GamePlayer[]): void {
    for (const p of riders) {
      const id = p.state.mount;
      if (!isMountId(id) || p.state.downed || t < p.state.mountReady) continue;
      if (this.cast(p, id, t)) p.state.mountReady = t + mountCooldown(id, mountLevelOf(p.state.mounts, id));
    }
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i]!;
      if (t < l.at) continue;
      this.later.splice(i, 1);
      l.run(t);
    }
    this.updateSpirits(dt, t);
  }

  private near(x: number, z: number, r: number): MountMob[] {
    return this.ops.alive().filter((b) => Math.hypot(b.m.x - x, b.m.z - z) - this.ops.radius(b) < r);
  }

  private worth(list: readonly MountMob[], min: number): boolean {
    return list.length >= min || list.some((b) => isBoss(b.m.kind as MonsterKind));
  }

  private stun(b: MountMob, seconds: number, t: number): void {
    b.stunUntil = Math.max(b.stunUntil, t + seconds * (isBoss(b.m.kind as MonsterKind) ? 0.3 : 1));
  }

  private push(b: MountMob, fromX: number, fromZ: number, dist: number): void {
    if (isBoss(b.m.kind as MonsterKind)) return;
    const dx = b.m.x - fromX;
    const dz = b.m.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    b.m.x += (dx / d) * dist;
    b.m.z += (dz / d) * dist;
  }

  /** Cast `id`'s skill now if it is worth it; false = not yet (nothing in range). */
  private cast(p: GamePlayer, id: MountId, t: number): boolean {
    const info = MOUNT_SKILLS[id];
    const s = p.sim.state;
    const lvl = Math.max(1, mountLevelOf(p.state.mounts, p.state.mount));
    const pow = this.power(p);
    const ctx = this.ops.ctx;
    switch (id) {
      case 'WOLF': {
        const list = this.near(s.x, s.z, info.range);
        if (!this.worth(list, info.minTargets)) return false;
        ctx.flash?.('HOWL', p.id, s.x, s.z, s.x, s.z, s.y, info.range);
        for (const b of list) {
          if (isBoss(b.m.kind as MonsterKind)) continue;
          b.fearUntil = t + FX.wolfFear;
          b.fearX = s.x;
          b.fearZ = s.z;
        }
        const n = lvl >= 3 ? 3 : 2;
        for (let k = 0; k < n; k++) {
          const angle = (k / n) * Math.PI * 2;
          const x = s.x + Math.sin(angle) * 1.5;
          const z = s.z + Math.cos(angle) * 1.5;
          const e = ctx.spawnEffect?.('SPIRIT_WOLF', p.id, x, z, FX.wolfSpirits) ?? null;
          if (e) e.y2 = lvl;
          this.spirits.push({ owner: p, x, z, until: t + FX.wolfSpirits, next: t + 0.3, angle, power: pow, e });
        }
        return true;
      }
      case 'HORSE': {
        // Charges along where it is running (or facing).
        const speed = Math.hypot(s.vx, s.vz);
        const yaw = speed > 1 ? Math.atan2(s.vx, s.vz) : s.yaw;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const lane = this.ops.alive().filter((b) => {
          const dx = b.m.x - s.x;
          const dz = b.m.z - s.z;
          const along = dx * fx + dz * fz;
          return along > 0 && along < FX.horseDash && Math.abs(dx * fz - dz * fx) < FX.horseWidth + this.ops.radius(b);
        });
        if (!this.worth(lane, info.minTargets)) return false;
        this.charge(p, fx, fz, pow, t);
        if (lvl >= 3) this.later.push({ at: t + 0.55, run: (tt) => this.charge(p, fx, fz, pow, tt) });
        return true;
      }
      case 'BULL': {
        const list = this.near(s.x, s.z, FX.bullRadius);
        if (!this.worth(list, info.minTargets)) return false;
        ctx.flash?.('BULL_STOMP', p.id, s.x, s.z, s.x, s.z, s.y, FX.bullRadius);
        for (const b of list) {
          this.ops.damage(b, FX.bullDamage * pow, p, t, { magic: true });
          this.stun(b, FX.bullStun, t);
        }
        if (lvl >= 3) {
          const x = s.x;
          const z = s.z;
          this.later.push({
            at: t + 0.6,
            run: (tt) => {
              ctx.flash?.('BULL_STOMP', p.id, x, z, x, z, 0, FX.bullAfterRadius);
              for (const b of this.near(x, z, FX.bullAfterRadius)) {
                this.ops.damage(b, FX.bullDamage * pow * 0.5, p, tt, { magic: true });
                this.push(b, x, z, 2.5);
              }
            },
          });
        }
        return true;
      }
      case 'EAGLE': {
        const list = this.near(s.x, s.z, info.range).sort((a, b) => Math.hypot(a.m.x - s.x, a.m.z - s.z) - Math.hypot(b.m.x - s.x, b.m.z - s.z));
        if (!this.worth(list, info.minTargets)) return false;
        const n = lvl >= 3 ? FX.eagleFeathersMax : FX.eagleFeathers;
        for (let k = 0; k < n; k++) {
          const b = list[k % list.length]!;
          this.later.push({
            at: t + k * 0.06,
            run: (tt) => {
              if (b.m.state === 'DIE') return;
              const st = p.sim.state;
              ctx.flash?.('FEATHER', p.id, st.x, st.z, b.m.x, b.m.z, st.y + 0.8, this.ops.centerY(b));
              this.ops.damage(b, FX.eagleDamage * pow, p, tt, { magic: true });
            },
          });
        }
        return true;
      }
      case 'SWORD': {
        // Kiếm Khí Trảm: sword-energy waves at the nearest monsters, piercing the line.
        const list = this.near(s.x, s.z, info.range).sort((a, b) => Math.hypot(a.m.x - s.x, a.m.z - s.z) - Math.hypot(b.m.x - s.x, b.m.z - s.z));
        if (!this.worth(list, info.minTargets)) return false;
        const n = lvl >= 3 ? 5 : 3;
        for (let k = 0; k < Math.min(n, list.length); k++) {
          const tgt = list[k]!;
          const a = Math.atan2(tgt.m.x - s.x, tgt.m.z - s.z);
          const fx = Math.sin(a);
          const fz = Math.cos(a);
          const len = info.range;
          ctx.flash?.('ESLASH', p.id, s.x, s.z, s.x + fx * len, s.z + fz * len, -1, 2.2);
          for (const b of this.ops.alive()) {
            const dx = b.m.x - s.x;
            const dz = b.m.z - s.z;
            const along = dx * fx + dz * fz;
            if (along < 0 || along > len || Math.abs(dx * fz - dz * fx) > 1.4 + this.ops.radius(b)) continue;
            this.ops.damage(b, FX.horseDamage * pow, p, t, { magic: true });
          }
        }
        return true;
      }
      case 'DRAGON': {
        // Toward the densest direction: try each monster in range as the cone's centre.
        const list = this.near(s.x, s.z, info.range);
        if (!this.worth(list, info.minTargets)) return false;
        let bestYaw = s.yaw;
        let best = -1;
        for (const c of list) {
          const yaw = Math.atan2(c.m.x - s.x, c.m.z - s.z);
          const n = list.filter((b) => this.inCone(s.x, s.z, yaw, b)).length;
          if (n > best) {
            best = n;
            bestYaw = yaw;
          }
        }
        const x2 = s.x + Math.sin(bestYaw) * info.range;
        const z2 = s.z + Math.cos(bestYaw) * info.range;
        ctx.flash?.('MOUNT_FIRE', p.id, s.x, s.z, x2, z2, s.y + 0.6, lvl);
        for (const b of list) {
          if (!this.inCone(s.x, s.z, bestYaw, b)) continue;
          this.ops.damage(b, FX.dragonDamage * pow, p, t, { magic: true });
          b.burnUntil = t + FX.dragonBurn;
          b.burnDps = Math.max(b.burnDps, 1.5 * pow * (lvl >= 3 ? 1.5 : 1));
          b.burnBy = p;
        }
        return true;
      }
    }
  }

  private inCone(x: number, z: number, yaw: number, b: MountMob): boolean {
    const a = Math.atan2(b.m.x - x, b.m.z - z);
    let d = Math.abs(a - yaw) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d < FX.dragonArc || Math.hypot(b.m.x - x, b.m.z - z) < this.ops.radius(b) + 1;
  }

  /** Xung Phong: dash forward, knocking everything in the lane aside. */
  private charge(p: GamePlayer, fx: number, fz: number, pow: number, t: number): void {
    const s = p.sim.state;
    const x2 = s.x + fx * FX.horseDash;
    const z2 = s.z + fz * FX.horseDash;
    this.ops.ctx.flash?.('CHARGE', p.id, s.x, s.z, x2, z2, s.y, Math.max(1, mountLevelOf(p.state.mounts, p.state.mount)));
    this.ops.dash(p, x2, s.y, z2, 0.32, t);
    for (const b of this.ops.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const along = dx * fx + dz * fz;
      const side = dx * fz - dz * fx;
      if (along < -0.5 || along > FX.horseDash + 1 || Math.abs(side) > FX.horseWidth + this.ops.radius(b)) continue;
      this.ops.damage(b, FX.horseDamage * pow, p, t, { magic: true });
      if (isBoss(b.m.kind as MonsterKind)) {
        b.m.x += fx * 1.2;
        b.m.z += fz * 1.2;
        continue;
      }
      // Thrown off to the side it was on, and a bit forward.
      const sgn = side >= 0 ? 1 : -1;
      b.m.x += fz * sgn * FX.horseKnock + fx * 1.5;
      b.m.z += -fx * sgn * FX.horseKnock + fz * 1.5;
      this.stun(b, 0.6, t);
    }
  }

  /** Sói ma: run to the nearest monster around the owner and bite; idle ones trot around the owner. */
  private updateSpirits(dt: number, t: number): void {
    for (let i = this.spirits.length - 1; i >= 0; i--) {
      const w = this.spirits[i]!;
      const o = w.owner.sim.state;
      if (t >= w.until || w.owner.state.roundState !== 'ACTIVE') {
        if (w.e) w.e.until = Math.min(w.e.until, t);
        this.spirits.splice(i, 1);
        continue;
      }
      let target: MountMob | null = null;
      let bestD = 12;
      for (const b of this.ops.alive()) {
        if (Math.hypot(b.m.x - o.x, b.m.z - o.z) > 12) continue;
        const d = Math.hypot(b.m.x - w.x, b.m.z - w.z);
        if (d < bestD) {
          bestD = d;
          target = b;
        }
      }
      let tx: number;
      let tz: number;
      if (target) {
        tx = target.m.x;
        tz = target.m.z;
      } else {
        w.angle += dt * 1.5;
        tx = o.x + Math.sin(w.angle) * 2;
        tz = o.z + Math.cos(w.angle) * 2;
      }
      const dx = tx - w.x;
      const dz = tz - w.z;
      const d = Math.hypot(dx, dz);
      const reach = target ? this.ops.radius(target) + 0.9 : 0.2;
      if (d > reach) {
        const step = Math.min(d - reach, 10 * dt);
        w.x += (dx / d) * step;
        w.z += (dz / d) * step;
      }
      if (w.e) {
        w.e.x = w.x;
        w.e.z = w.z;
        w.e.y = Math.max(0, o.y > 3 && !target ? o.y : 0);
        if (d > 0.05) w.e.yaw = Math.atan2(dx, dz);
      }
      if (target && d <= reach + 0.3 && t >= w.next) {
        w.next = t + FX.wolfSpiritEvery;
        this.ops.ctx.flash?.('SLASH', w.owner.id, w.x, w.z, target.m.x, target.m.z);
        this.ops.damage(target, FX.wolfSpiritBite * w.power, w.owner, t, { magic: true });
      }
    }
  }
}
