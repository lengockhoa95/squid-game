import { maxHpFor, parseKit, MAP, isBoss, sidePoint, type MonsterKind } from '@sp/shared';
import type { ElementEffect, Monster } from '@sp/shared/schema';
import type { GamePlayer, MinigameContext } from '../framework/types.ts';

/** The monster fields the element code touches (Castle's MonsterBrain has them all). */
export interface Mob {
  m: Monster;
  side: number;
  lane: number;
  inside: boolean;
  stunUntil: number;
  confusedUntil: number;
  wanderYaw: number;
  burnUntil: number;
  burnDps: number;
  burnBy?: GamePlayer;
  frostUntil: number;
  frostMul: number;
  vulnerableUntil?: number;
  darkLevel?: number;
}

/** What the element code needs from the castle. */
export interface CastleOps {
  ctx: MinigameContext;
  alive(): Mob[];
  radius(b: Mob): number;
  centerY(b: Mob): number;
  damage(b: Mob, amount: number, by: GamePlayer, t: number, opts?: { magic?: boolean; weapon?: boolean; crit?: boolean; fromX?: number; fromZ?: number }): void;
  /** Height of the floor under (x, z) at or below `below` (clones stand on it, never in the air). */
  floorAt(x: number, z: number, below: number): number;
  /** Current weapon of a player (clones copy it). */
  weaponOf(p: GamePlayer): { damage: number; range: number; ranged: boolean; cooldown: number };
}

interface Zone {
  kind: 'FIELD' | 'POOL' | 'VORTEX' | 'FIREPATCH' | 'CLOUD' | 'PORTAL' | 'TURRET';
  e: ElementEffect | null;
  owner: GamePlayer;
  x: number;
  z: number;
  r: number;
  until: number;
  level: number;
  tick: number;
  /** Moving zones (vortices). */
  vx?: number;
  vz?: number;
  /** Circling the castle centre, or a player (`around`). */
  orbit?: { angle: number; radius: number; around?: GamePlayer; speed?: number };
}

interface Clone {
  e: ElementEffect;
  owner: GamePlayer;
  until: number;
  pct: number;
  cardFx: boolean;
  explode: boolean;
  ready: number;
}

/**
 * Nguyên tố in Thủ Thành, 5 levels each (see ELEMENT_TIERS). Everything hits monsters only.
 * Long-lived effects are synced as ElementEffects the client draws (FIELD, POOL, VORTEX, …).
 */
export class CastleElements {
  private readonly ops: CastleOps;
  private readonly zones: Zone[] = [];
  private readonly clones: Clone[] = [];
  private readonly strikes: Array<{ at: number; x: number; z: number; by: GamePlayer; dmg: number; stun: number }> = [];
  private readonly storms: Array<{ until: number; x: number; z: number; by: GamePlayer; next: number }> = [];
  /** Hắc Dạ: the whole team hits harder until then. */
  nightUntil = 0;

  constructor(ops: CastleOps) {
    this.ops = ops;
  }

  private get ctx(): MinigameContext {
    return this.ops.ctx;
  }

  private spawn(kind: string, owner: GamePlayer, x: number, z: number, seconds: number, radius = 0): ElementEffect | null {
    const e = this.ctx.spawnEffect?.(kind, owner.id, x, z, seconds) ?? null;
    if (e) {
      e.y2 = radius; // the client sizes the effect from this
      e.y = 0;
    }
    return e;
  }

  private within(x: number, z: number, r: number): Mob[] {
    return this.ops.alive().filter((b) => Math.hypot(b.m.x - x, b.m.z - z) <= r + this.ops.radius(b));
  }

  /** Send a monster back to its lair (Hoán đổi). */
  private sendHome(b: Mob, by: GamePlayer): void {
    if (isBoss(b.m.kind as MonsterKind)) return;
    const home = sidePoint(b.side, MAP.lairR, b.lane * 2);
    this.ctx.flash?.('SWAP', by.id, b.m.x, b.m.z, home.x, home.z);
    b.m.x = home.x;
    b.m.z = home.z;
    b.inside = false;
  }

  private strike(x: number, z: number, by: GamePlayer, t: number, dmg: number, stun: number): void {
    const hit = this.within(x, z, 3.5);
    if (hit.length === 0) this.ctx.flash?.('BOLT', by.id, x, z);
    for (const b of hit) {
      this.ctx.flash?.('BOLT', by.id, b.m.x, b.m.z);
      this.ops.damage(b, dmg, by, t, { magic: true });
      b.stunUntil = Math.max(b.stunUntil, t + stun * (isBoss(b.m.kind) ? 0.4 : 1));
    }
  }

  /** A zone for the class skills (Phong Bạo vortices, Thiên Thạch fire sea). */
  addZone(kind: 'VORTEX' | 'FIREPATCH', owner: GamePlayer, x: number, z: number, r: number, seconds: number, level: number, orbit?: { around: GamePlayer; angle: number; radius: number; speed: number }, t = 0): void {
    const start = orbit ? { x: x + Math.cos(orbit.angle) * orbit.radius, z: z + Math.sin(orbit.angle) * orbit.radius } : { x, z };
    this.zones.push({ kind, e: this.spawn(kind, owner, start.x, start.z, seconds, r), owner, x: start.x, z: start.z, r, until: t + seconds, level, tick: 0, orbit });
  }

  /** Returns true (used), false (nothing to do: no cooldown) or a cooldown multiplier. */
  cast(element: string, p: GamePlayer, x: number, z: number, t: number, rawX: number, rawZ: number): boolean | number {
    const L = Math.max(1, Math.min(5, p.state.elementLevel || 1));
    const s = p.sim.state;
    const dirX = x - s.x;
    const dirZ = z - s.z;
    const dLen = Math.hypot(dirX, dirZ) || 1;
    const fx = dirX / dLen;
    const fz = dirZ / dLen;
    switch (element) {
      case 'THUNDER': {
        this.strike(x, z, p, t, 5, 2);
        if (L >= 2) {
          // Chain to 3 more monsters around.
          const near = this.ops.alive().filter((b) => Math.hypot(b.m.x - x, b.m.z - z) < 8).sort((a, c) => Math.hypot(a.m.x - x, a.m.z - z) - Math.hypot(c.m.x - x, c.m.z - z)).slice(0, 4);
          for (const b of near.slice(1)) {
            this.ctx.flash?.('BOLT', p.id, b.m.x, b.m.z);
            this.ops.damage(b, 3, p, t, { magic: true });
            b.stunUntil = Math.max(b.stunUntil, t + 1);
          }
        }
        if (L >= 3) this.zones.push({ kind: 'FIELD', e: this.spawn('FIELD', p, x, z, 4, 2.5), owner: p, x, z, r: 2.5, until: t + 4, level: L, tick: 0 });
        if (L >= 4) for (const dt of [0.35, 0.7]) this.strikes.push({ at: t + dt, x, z, by: p, dmg: 4, stun: 1 });
        if (L >= 5) this.storms.push({ until: t + 4, x, z, by: p, next: t + 0.2 });
        return true;
      }
      case 'EARTH': {
        const pillars = L >= 2 ? [-2.2, 0, 2.2] : [0];
        for (const off of pillars) {
          const px = x - fz * off;
          const pz = z + fx * off;
          this.spawn('PILLAR', p, px, pz, 4);
          if (L >= 3) {
            this.ctx.flash?.('SMASH', p.id, px, pz);
            for (const b of this.within(px, pz, 3)) this.ops.damage(b, 3, p, t, { magic: true });
          }
          if (L >= 4) this.zones.push({ kind: 'TURRET', e: null, owner: p, x: px, z: pz, r: 8, until: t + 4, level: L, tick: 0 });
        }
        if (L >= 5) {
          // Địa Long Thức Tỉnh: a ring of spikes, everything around is thrown up.
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            this.spawn('PILLAR', p, s.x + Math.cos(a) * 4, s.z + Math.sin(a) * 4, 3);
          }
          this.ctx.flash?.('QUAKE', p.id, s.x, s.z);
          for (const b of this.within(s.x, s.z, 7)) {
            this.ops.damage(b, 8, p, t, { magic: true });
            b.stunUntil = Math.max(b.stunUntil, t + 1.2);
          }
        }
        return true;
      }
      case 'WATER': {
        const r = L >= 2 ? 3.3 : 2.2;
        this.zones.push({ kind: 'POOL', e: this.spawn('POOL', p, x, z, 5, r), owner: p, x, z, r, until: t + 5, level: L, tick: L >= 4 ? 0 : Infinity });
        if (L >= 5) {
          // Hồng Thuỷ: a wave rolls forward from the caster, pushing the crowd back.
          const e = this.spawn('WAVE', p, s.x, s.z, 1, 4);
          if (e) {
            e.x2 = s.x + fx * 12;
            e.z2 = s.z + fz * 12;
          }
          for (const b of this.ops.alive()) {
            const ox = b.m.x - s.x;
            const oz = b.m.z - s.z;
            const along = ox * fx + oz * fz;
            if (along < 0 || along > 12 || Math.abs(ox * fz - oz * fx) > 3) continue;
            this.ops.damage(b, 4, p, t, { magic: true });
            if (isBoss(b.m.kind)) continue;
            b.m.x += fx * 10;
            b.m.z += fz * 10;
            b.stunUntil = Math.max(b.stunUntil, t + 0.8);
          }
        }
        return true;
      }
      case 'WIND': {
        const r = L >= 2 ? 6.5 : 5;
        this.ctx.flash?.('WIND', p.id, s.x, s.z);
        for (const b of this.within(s.x, s.z, r)) {
          this.ops.damage(b, 2, p, t, { magic: true });
          if (isBoss(b.m.kind)) continue;
          const dx = b.m.x - s.x;
          const dz = b.m.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          b.m.x += (dx / d) * 4;
          b.m.z += (dz / d) * 4;
          b.stunUntil = Math.max(b.stunUntil, t + (L >= 2 ? 1 : 0.6));
        }
        if (L >= 3 && L < 5) {
          const moving = L >= 4;
          this.zones.push({ kind: 'VORTEX', e: this.spawn('VORTEX', p, s.x, s.z, 4, 5), owner: p, x: s.x, z: s.z, r: 5, until: t + 4, level: L, tick: 0, vx: moving ? fx * 5 : 0, vz: moving ? fz * 5 : 0 });
        }
        if (L >= 5) {
          for (let k = 0; k < 3; k++) {
            const angle = (k / 3) * Math.PI * 2;
            this.zones.push({ kind: 'VORTEX', e: this.spawn('VORTEX', p, 0, 0, 6, 6), owner: p, x: Math.cos(angle) * (MAP.wallIn + 6), z: Math.sin(angle) * (MAP.wallIn + 6), r: 6, until: t + 6, level: L, tick: 0, orbit: { angle, radius: MAP.wallIn + 6 } });
          }
        }
        return true;
      }
      case 'FIRE': {
        const seconds = 2.5 * (1 + 0.2 * (L - 1));
        p.state.hasteUntil = t + seconds;
        this.spawn('FIRE', p, s.x, s.z, seconds);
        if (L >= 5) {
          // Hoả Phượng Hoàng: a phoenix of flame streaks ahead, burning everything in its path.
          const e = this.spawn('PHOENIX', p, s.x, s.z, 1.2, 2);
          if (e) {
            e.x2 = s.x + fx * 16;
            e.z2 = s.z + fz * 16;
          }
          for (const b of this.ops.alive()) {
            const ox = b.m.x - s.x;
            const oz = b.m.z - s.z;
            const along = ox * fx + oz * fz;
            if (along < 0 || along > 16 || Math.abs(ox * fz - oz * fx) > 2 + this.ops.radius(b)) continue;
            this.ops.damage(b, 8, p, t, { magic: true });
            b.burnUntil = t + 3;
            b.burnDps = Math.max(b.burnDps, 3);
            b.burnBy = p;
          }
        }
        return true;
      }
      case 'DARK': {
        this.darkCloud(p, x, z, t, L);
        if (L >= 4) this.zones.push({ kind: 'CLOUD', e: this.spawn('CLOUD', p, x, z, 4, 5), owner: p, x, z, r: 5, until: t + 4, level: L, tick: 0 });
        else this.spawn('CLOUD', p, x, z, 1.2, 5);
        if (L >= 5) {
          // Hắc Dạ: night falls over the whole battlefield.
          this.nightUntil = t + 5;
          this.spawn('NIGHT', p, 0, 0, 5);
          for (const b of this.ops.alive()) this.confuse(b, t, 5, L);
        }
        return true;
      }
      case 'SWAP': {
        if (L >= 5) {
          for (const b of this.within(s.x, s.z, 10)) this.sendHome(b, p);
          return true;
        }
        const pool = this.within(x, z, L >= 2 ? 6 : 4).filter((b) => !isBoss(b.m.kind)).sort((a, c) => Math.hypot(a.m.x - x, a.m.z - z) - Math.hypot(c.m.x - x, c.m.z - z));
        if (pool.length === 0 && L < 4) return false;
        if (L >= 3 && pool[0]) {
          // Change places with the closest one.
          const b = pool[0];
          this.ctx.flash?.('SWAP', p.id, s.x, s.z, b.m.x, b.m.z);
          const bx = b.m.x;
          const bz = b.m.z;
          b.m.x = s.x;
          b.m.z = s.z;
          s.x = bx;
          s.z = bz;
          for (const o of pool.slice(1, 3)) this.sendHome(o, p);
        } else {
          for (const b of pool.slice(0, L >= 2 ? 3 : 1)) this.sendHome(b, p);
        }
        if (L >= 4) this.zones.push({ kind: 'PORTAL', e: this.spawn('PORTAL', p, x, z, 4, 2), owner: p, x, z, r: 2, until: t + 4, level: L, tick: 0 });
        return true;
      }
      case 'CLONE': {
        const count = L >= 5 ? 5 : L >= 3 ? 3 : 2;
        const seconds = L >= 2 ? 7 : 5;
        const pct = [0.4, 0.55, 0.55, 0.65, 0.8][L - 1]!;
        for (let k = 0; k < count; k++) {
          const a = (k / count) * Math.PI * 2;
          const e = this.spawn('CLONE', p, s.x + Math.cos(a) * 1.2, s.z + Math.sin(a) * 1.2, seconds);
          if (!e) continue;
          e.y = this.ops.floorAt(e.x, e.z, s.y);
          e.yaw = s.yaw;
          this.clones.push({ e, owner: p, until: t + seconds, pct, cardFx: L >= 4, explode: L >= 5, ready: t + 0.4 + k * 0.15 });
        }
        return true;
      }
      case 'BLINK': {
        const range = L >= 2 ? 9 : 5;
        const rx = rawX - s.x;
        const rz = rawZ - s.z;
        const rl = Math.hypot(rx, rz) || 1;
        const k = Math.min(range, rl) / rl;
        const ox = s.x;
        const oz = s.z;
        if (L >= 5) {
          // Thuấn Sát: flash through the 5 nearest monsters, a crit on each.
          const w = this.ops.weaponOf(p);
          const targets = this.within(s.x, s.z, 10).sort((a, c) => Math.hypot(a.m.x - s.x, a.m.z - s.z) - Math.hypot(c.m.x - s.x, c.m.z - s.z)).slice(0, 5);
          let px = s.x;
          let pz = s.z;
          for (const b of targets) {
            this.ctx.flash?.('BLINK', p.id, b.m.x, b.m.z, px, pz);
            this.ops.damage(b, w.damage * 2.5, p, t, { crit: true, weapon: true });
            px = b.m.x;
            pz = b.m.z;
          }
          if (targets.length > 0) {
            s.x = px;
            s.z = pz;
            return true;
          }
        }
        s.x = ox + rx * k;
        s.z = oz + rz * k;
        this.ctx.flash?.('BLINK', p.id, s.x, s.z, ox, oz);
        if (L >= 2) {
          this.ctx.flash?.('QUAKE', p.id, s.x, s.z);
          for (const b of this.within(s.x, s.z, 3)) this.ops.damage(b, 3, p, t, { magic: true });
        }
        if (L >= 4) this.zones.push({ kind: 'PORTAL', e: this.spawn('PORTAL', p, ox, oz, 6, 1.4), owner: p, x: ox, z: oz, r: 1.4, until: t + 6, level: L, tick: 0 });
        return L >= 3 ? 0.5 : true;
      }
      default:
        return false;
    }
  }

  private confuse(b: Mob, t: number, seconds: number, level: number): void {
    const d = seconds * (isBoss(b.m.kind) ? 0.4 : 1);
    b.confusedUntil = Math.max(b.confusedUntil, t + d);
    b.wanderYaw = this.ctx.rng() * Math.PI * 2;
    b.darkLevel = level;
    if (level >= 3) b.vulnerableUntil = Math.max(b.vulnerableUntil ?? 0, t + d);
  }

  private darkCloud(_p: GamePlayer, x: number, z: number, t: number, level: number): void {
    for (const b of this.within(x, z, 5)) this.confuse(b, t, 3.5, level);
  }

  /** Lửa level 3: weapon hits set monsters on fire while hasted. */
  onWeaponHit(b: Mob, p: GamePlayer, t: number): void {
    if (p.state.element === 'FIRE' && p.state.elementLevel >= 3 && t < p.state.hasteUntil) {
      b.burnUntil = t + 3;
      b.burnDps = Math.max(b.burnDps, 2);
      b.burnBy = p;
    }
  }

  /** Slow factor for a walking monster standing at (x, z) (Nước pools). */
  poolSlow(x: number, z: number): number {
    let k = 1;
    for (const zn of this.zones) {
      if (zn.kind !== 'POOL' || Math.hypot(x - zn.x, z - zn.z) > zn.r) continue;
      k = Math.min(k, zn.level >= 2 ? 0.35 : 0.5);
    }
    return k;
  }

  get night(): boolean {
    return this.ctx.match.gameTime < this.nightUntil;
  }

  update(dt: number, t: number, players: readonly GamePlayer[]): void {
    // Delayed lightning (level 4) and storms (level 5).
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]!;
      if (t < s.at) continue;
      this.strikes.splice(i, 1);
      this.strike(s.x, s.z, s.by, t, s.dmg, s.stun);
    }
    for (let i = this.storms.length - 1; i >= 0; i--) {
      const st = this.storms[i]!;
      if (t >= st.until) {
        this.storms.splice(i, 1);
        continue;
      }
      if (t < st.next) continue;
      st.next = t + 0.25;
      const pool = this.ops.alive().filter((b) => Math.hypot(b.m.x - st.x, b.m.z - st.z) < 12);
      const b = pool[Math.floor(this.ctx.rng() * pool.length)];
      if (b) this.strike(b.m.x, b.m.z, st.by, t, 4, 0.5);
      else this.ctx.flash?.('BOLT', st.by.id, st.x + (this.ctx.rng() - 0.5) * 20, st.z + (this.ctx.rng() - 0.5) * 20);
    }
    // Lửa: a burning trail (2) and a burning aura (4) while hasted.
    for (const p of players) {
      if (p.state.element !== 'FIRE' || t >= p.state.hasteUntil || p.state.elementLevel < 2) continue;
      const s = p.sim.state;
      const last = this.trailAt.get(p.id) ?? 0;
      if (t - last > 0.25) {
        this.trailAt.set(p.id, t);
        this.zones.push({ kind: 'FIREPATCH', e: this.spawn('FIREPATCH', p, s.x, s.z, 3, 1.2), owner: p, x: s.x, z: s.z, r: 1.2, until: t + 3, level: p.state.elementLevel, tick: 0 });
      }
      if (p.state.elementLevel >= 4) {
        for (const b of this.within(s.x, s.z, 2)) {
          b.burnUntil = t + 2;
          b.burnDps = Math.max(b.burnDps, 2.5);
          b.burnBy = p;
        }
      }
    }
    // Zones.
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zn = this.zones[i]!;
      if (t >= zn.until) {
        this.zones.splice(i, 1);
        continue;
      }
      if (zn.orbit) {
        zn.orbit.angle += dt * (zn.orbit.speed ?? 0.6);
        const c = zn.orbit.around?.sim.state;
        zn.x = (c?.x ?? 0) + Math.cos(zn.orbit.angle) * zn.orbit.radius;
        zn.z = (c?.z ?? 0) + Math.sin(zn.orbit.angle) * zn.orbit.radius;
      } else if (zn.vx || zn.vz) {
        zn.x += (zn.vx ?? 0) * dt;
        zn.z += (zn.vz ?? 0) * dt;
      }
      if (zn.e) {
        zn.e.x = zn.x;
        zn.e.z = zn.z;
      }
      const tick = t >= zn.tick;
      switch (zn.kind) {
        case 'FIELD':
          if (!tick) break;
          zn.tick = t + 0.5;
          for (const b of this.within(zn.x, zn.z, zn.r)) {
            this.ops.damage(b, 1.5, zn.owner, t, { magic: true });
            b.stunUntil = Math.max(b.stunUntil, t + 0.3);
          }
          break;
        case 'POOL':
          // Level 3: allies in the pool heal; level 4: the pool freezes monsters every 2 s.
          if (zn.level >= 3) {
            for (const p of players) {
              if (p.state.downed || Math.hypot(p.sim.state.x - zn.x, p.sim.state.z - zn.z) > zn.r) continue;
              this.healAcc.set(p.id, (this.healAcc.get(p.id) ?? 0) + 6 * dt);
              const whole = Math.floor(this.healAcc.get(p.id)!);
              if (whole > 0) {
                this.healAcc.set(p.id, this.healAcc.get(p.id)! - whole);
                p.state.hp = Math.min(maxHpFor(parseKit(p.state.kit).armor), p.state.hp + whole);
              }
            }
          }
          if (zn.level >= 4 && tick) {
            zn.tick = t + 2;
            for (const b of this.within(zn.x, zn.z, zn.r)) {
              b.stunUntil = Math.max(b.stunUntil, t + 1.5 * (isBoss(b.m.kind) ? 0.3 : 1));
              b.frostUntil = t + 1.5;
              b.frostMul = 0.5;
            }
          }
          break;
        case 'VORTEX':
          for (const b of this.within(zn.x, zn.z, zn.r)) {
            if (isBoss(b.m.kind)) continue;
            const dx = zn.x - b.m.x;
            const dz = zn.z - b.m.z;
            const d = Math.hypot(dx, dz) || 1;
            const pull = Math.min(d, 3.5 * dt);
            b.m.x += (dx / d) * pull;
            b.m.z += (dz / d) * pull;
          }
          if (tick) {
            zn.tick = t + 0.5;
            for (const b of this.within(zn.x, zn.z, zn.r)) this.ops.damage(b, zn.level >= 5 ? 1 : 0.6, zn.owner, t, { magic: true });
          }
          break;
        case 'FIREPATCH':
          for (const b of this.within(zn.x, zn.z, zn.r)) {
            b.burnUntil = t + 2;
            b.burnDps = Math.max(b.burnDps, 2);
            b.burnBy = zn.owner;
          }
          break;
        case 'CLOUD':
          if (!tick) break;
          zn.tick = t + 0.5;
          this.darkCloud(zn.owner, zn.x, zn.z, t, zn.level);
          break;
        case 'PORTAL':
          if (zn.owner.state.element === 'SWAP') {
            for (const b of this.within(zn.x, zn.z, zn.r)) this.sendHome(b, zn.owner);
          } else {
            // Không gian 4: teammates stepping in are sent to the caster.
            for (const p of players) {
              if (p === zn.owner) continue;
              const s = p.sim.state;
              if (Math.hypot(s.x - zn.x, s.z - zn.z) > zn.r || t < (this.portalUsed.get(p.id) ?? 0)) continue;
              this.portalUsed.set(p.id, t + 1.5);
              this.ctx.flash?.('BLINK', p.id, zn.owner.sim.state.x, zn.owner.sim.state.z, s.x, s.z);
              s.x = zn.owner.sim.state.x + 1;
              s.z = zn.owner.sim.state.z;
            }
          }
          break;
        case 'TURRET':
          if (!tick) break;
          zn.tick = t + 1;
          {
            const target = this.within(zn.x, zn.z, zn.r)[0];
            if (target) {
              this.ctx.flash?.('SHOT', zn.owner.id, zn.x, zn.z, target.m.x, target.m.z, 3, this.ops.centerY(target));
              this.ops.damage(target, 3, zn.owner, t, { magic: true });
            }
          }
          break;
      }
    }
    // Bóng tối 2: lost monsters bite each other.
    for (const b of this.ops.alive()) {
      if (t >= b.confusedUntil || (b.darkLevel ?? 1) < 2) continue;
      const other = this.ops.alive().find((o) => o !== b && Math.hypot(o.m.x - b.m.x, o.m.z - b.m.z) < 2);
      if (other) {
        other.m.hp = Math.max(0.01, other.m.hp - 2 * dt);
        other.m.hitAt = t;
      }
    }
    this.updateClones(dt, t);
  }

  private readonly trailAt = new Map<string, number>();
  private readonly healAcc = new Map<string, number>();
  private readonly portalUsed = new Map<string, number>();

  /** Phân thân: copies of the caster that fight with the caster's weapon. */
  private updateClones(dt: number, t: number): void {
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i]!;
      if (t >= c.until) {
        if (c.explode) {
          this.ctx.flash?.('EXPLODE', c.owner.id, c.e.x, c.e.z);
          for (const b of this.within(c.e.x, c.e.z, 3)) this.ops.damage(b, 6, c.owner, t, { magic: true });
        }
        this.clones.splice(i, 1);
        continue;
      }
      const w = this.ops.weaponOf(c.owner);
      const reach = w.ranged ? Math.min(w.range, 12) : w.range * 0.8;
      let target: Mob | null = null;
      let best = 20;
      for (const b of this.ops.alive()) {
        if (b.m.y > 3 && !w.ranged) continue;
        const d = Math.hypot(b.m.x - c.e.x, b.m.z - c.e.z);
        if (d < best) {
          best = d;
          target = b;
        }
      }
      if (!target) continue;
      const dx = target.m.x - c.e.x;
      const dz = target.m.z - c.e.z;
      c.e.yaw = Math.atan2(dx, dz);
      if (best > reach + this.ops.radius(target) * 0.5) {
        const step = Math.min(best - reach * 0.7, 6 * dt);
        c.e.x += (dx / best) * step;
        c.e.z += (dz / best) * step;
        c.e.y = this.ops.floorAt(c.e.x, c.e.z, c.e.y);
        continue;
      }
      if (t < c.ready) continue;
      c.ready = t + w.cooldown * 1.3;
      if (w.ranged) this.ctx.flash?.('SHOT', c.owner.id, c.e.x, c.e.z, target.m.x, target.m.z, c.e.y + 1, this.ops.centerY(target));
      else this.ctx.flash?.('SLASH', c.owner.id, c.e.x, c.e.z, c.e.x + (dx / (best || 1)) * w.range, c.e.z + (dz / (best || 1)) * w.range);
      this.ops.damage(target, w.damage * c.pct, c.owner, t, { weapon: c.cardFx, magic: !c.cardFx, fromX: c.e.x, fromZ: c.e.z });
    }
  }
}
