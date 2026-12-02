import { CASTLE_ELEMENTS, ELEMENTS, KET_GIOI, ELEMENT_CC, FX_ULT, MAP, elementCode, elementScale, isBoss, maxHpFor, parseKit, sidePoint, type ElementId, type MonsterKind } from '@sp/shared';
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
  /** Kháng khống chế: element crowd control spent in the current window. */
  ccFrom?: number;
  ccSpent?: number;
  ccImmuneUntil?: number;
  /** Hất tung (arc) or nhốt (hold, floating) — ground monsters only. */
  lift?: { start: number; until: number; base: number; h: number; hold: boolean };
  /** Cuồng Lôi 4: hits on it arc to a neighbour. */
  chargedUntil?: number;
  chargedBy?: GamePlayer;
  chargeNext?: number;
  /** Liệt Hỏa: the level of the fire on it (2 spreads, 3 grows) and the extra burn. */
  fireLevel?: number;
  fireStack?: number;
  spreadNext?: number;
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
  /** Current wave (element damage grows with it). */
  wave(): number;
  /** Càn Khôn 5: patch the gate nearest (x, z) by this share of its max. */
  healGate(x: number, z: number, frac: number, by: GamePlayer): void;
}

/** Bão Táp: monsters are carried round the eye on this ring (m), at this speed (m/s). */
export const TEMPEST_RING = 2.2;
export const TEMPEST_SWIRL = 7;

type ZoneKind = 'FIELD' | 'POOL' | 'VORTEX' | 'FIREPATCH' | 'CLOUD' | 'PORTAL' | 'FLAME' | 'RUBBLE' | 'PRISON' | 'STORM' | 'TEMPEST' | 'VOLCANO' | 'RIFT';

interface Zone {
  kind: ZoneKind;
  e: ElementEffect | null;
  owner: GamePlayer;
  x: number;
  z: number;
  r: number;
  until: number;
  level: number;
  tick: number;
  /** Moving zones (vortices, storms). */
  vx?: number;
  vz?: number;
  /** Circling a player (class skills). */
  orbit?: { angle: number; radius: number; around?: GamePlayer; speed?: number };
  /** Direction (flame cone, rift end). */
  dx?: number;
  dz?: number;
  len?: number;
  /** Water pool: frozen once (level 4). */
  frozen?: boolean;
  /** Hắc Dạ: the giant cloud. */
  night?: boolean;
  /** Monsters held by a prison / gathered by a vortex. */
  held?: Set<Mob>;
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

interface Ghost {
  e: ElementEffect | null;
  owner: GamePlayer;
  x: number;
  z: number;
  until: number;
  ready: number;
}

/** Monsters kept off-limits for pulls / lifts. */
function heavy(b: Mob): boolean {
  return isBoss(b.m.kind as MonsterKind) || b.m.y > 3;
}

/**
 * Nguyên tố in Thủ Thành, 5 levels each (CASTLE_ELEMENTS). Everything hits monsters only. Long-lived
 * effects are synced as ElementEffects the client draws (see the spec's effect protocol).
 */
export class CastleElements {
  private readonly ops: CastleOps;
  private readonly zones: Zone[] = [];
  private readonly clones: Clone[] = [];
  private readonly ghosts: Ghost[] = [];
  /** Delayed actions (eruptions, shattering pillars, the dragon's path). */
  private readonly later: Array<{ at: number; run: (t: number) => void }> = [];
  /** Hư Không 3: the second blink is ready until then. */
  private readonly blinkAgain = new Map<string, number>();
  /** Hắc Dạ: monsters inside a giant cloud last tick (they rise as ghosts if they die there). */
  private readonly inNight = new Map<Mob, { owner: GamePlayer; x: number; z: number }>();
  private readonly healAcc = new Map<string, number>();
  /** Monsters in the air (thrown up / held) — they come down even if they die up there. */
  private readonly lifted = new Set<Mob>();

  constructor(ops: CastleOps) {
    this.ops = ops;
  }

  private get ctx(): MinigameContext {
    return this.ops.ctx;
  }

  /** Element damage for the current wave. */
  private s(n: number): number {
    return n * elementScale(this.ops.wave());
  }

  private spawn(kind: string, owner: GamePlayer, x: number, z: number, seconds: number, radius = 0): ElementEffect | null {
    const e = this.ctx.spawnEffect?.(kind, owner.id, x, z, seconds) ?? null;
    if (e) {
      e.y2 = radius; // the client sizes the effect from this
      e.y = 0;
    }
    return e;
  }

  private burst(owner: GamePlayer, el: ElementId, x: number, z: number, r: number): void {
    this.ctx.flash?.('E_BURST', owner.id, x, z, x, z, elementCode(el), r);
  }

  private within(x: number, z: number, r: number): Mob[] {
    return this.ops.alive().filter((b) => Math.hypot(b.m.x - x, b.m.z - z) <= r + this.ops.radius(b));
  }

  /** Monsters in a cone from (x, z) along (fx, fz). */
  private inCone(x: number, z: number, fx: number, fz: number, len: number, halfAngle: number): Mob[] {
    const cos = Math.cos(halfAngle);
    return this.ops.alive().filter((b) => {
      const ox = b.m.x - x;
      const oz = b.m.z - z;
      const d = Math.hypot(ox, oz);
      if (d > len + this.ops.radius(b)) return false;
      if (d < 1.2) return true;
      return (ox * fx + oz * fz) / d >= cos;
    });
  }

  /** Monsters near the segment (x1, z1)–(x2, z2). */
  private nearLine(x1: number, z1: number, x2: number, z2: number, width: number): Mob[] {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len2 = dx * dx + dz * dz || 1;
    return this.ops.alive().filter((b) => {
      const k = Math.max(0, Math.min(1, ((b.m.x - x1) * dx + (b.m.z - z1) * dz) / len2));
      return Math.hypot(b.m.x - (x1 + dx * k), b.m.z - (z1 + dz * k)) <= width + this.ops.radius(b);
    });
  }

  // --- crowd control -----------------------------------------------------------------------------

  /**
   * Kháng khống chế: how long this control really lasts (0 while immune). Only the time it adds on
   * top of what is already running (`until`) counts toward the limit.
   */
  private cc(b: Mob, seconds: number, t: number, until: number): number {
    if (seconds <= 0 || (b.ccImmuneUntil ?? 0) > t) return 0;
    const s = seconds * (isBoss(b.m.kind as MonsterKind) ? ELEMENT_CC.bossMul : 1);
    if (t - (b.ccFrom ?? -99) > ELEMENT_CC.window) {
      b.ccFrom = t;
      b.ccSpent = 0;
    }
    b.ccSpent = (b.ccSpent ?? 0) + Math.max(0, t + s - Math.max(t, until));
    if (b.ccSpent > ELEMENT_CC.max) {
      b.ccImmuneUntil = Math.max(until, t + s) + ELEMENT_CC.immune;
      b.ccFrom = -99;
      this.ctx.flash?.('E_IMMUNE', '', b.m.x, b.m.z);
    }
    return s;
  }

  private stun(b: Mob, seconds: number, t: number): void {
    const d = this.cc(b, seconds, t, b.stunUntil);
    if (d > 0) b.stunUntil = Math.max(b.stunUntil, t + d);
  }

  /** Hất tung: thrown up (stunned) for `seconds`. Bosses and fliers only get the stun. */
  private toss(b: Mob, seconds: number, t: number, height = 2.2): void {
    const d = this.cc(b, seconds, t, b.stunUntil);
    if (d <= 0) return;
    b.stunUntil = Math.max(b.stunUntil, t + d);
    if (heavy(b) || b.lift) return;
    b.lift = { start: t, until: t + d, base: b.m.y, h: height, hold: false };
    this.lifted.add(b);
    this.ctx.flash?.('E_TOSS', '', b.m.x, b.m.z);
  }

  /** Nhốt: floating, unable to act, until `until` (not limited by Kháng khống chế: it is the big one). */
  private hold(b: Mob, until: number, t: number): void {
    if (heavy(b)) return;
    b.stunUntil = Math.max(b.stunUntil, until);
    const base = b.lift ? b.lift.base : b.m.y;
    b.lift = { start: t, until, base, h: 1.2, hold: true };
    this.lifted.add(b);
  }

  private confuse(b: Mob, t: number, seconds: number, level: number): void {
    const d = this.cc(b, seconds, t, b.confusedUntil);
    if (d <= 0) return;
    b.confusedUntil = Math.max(b.confusedUntil, t + d);
    b.wanderYaw = this.ctx.rng() * Math.PI * 2;
    b.darkLevel = level;
    if (level >= 3) b.vulnerableUntil = Math.max(b.vulnerableUntil ?? 0, t + d);
  }

  private push(b: Mob, fromX: number, fromZ: number, dist: number): void {
    if (heavy(b)) return;
    const dx = b.m.x - fromX;
    const dz = b.m.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    b.m.x += (dx / d) * dist;
    b.m.z += (dz / d) * dist;
  }

  private ignite(b: Mob, p: GamePlayer, t: number, dps: number, level: number): void {
    const grow = level >= 3 && t < b.burnUntil ? Math.min(2, (b.fireStack ?? 0) + 0.5) : 0;
    b.fireStack = grow;
    b.burnUntil = t + 3;
    b.burnDps = Math.max(b.burnDps, this.s(dps + grow));
    b.burnBy = p;
    b.fireLevel = Math.max(b.fireLevel ?? 0, level);
  }

  /** Send a monster back to its lair (Càn Khôn). */
  private sendHome(b: Mob, by: GamePlayer, t: number, stun = 0, ult = false): void {
    if (isBoss(b.m.kind as MonsterKind)) return;
    const home = sidePoint(b.side, MAP.lairR, b.lane * 2);
    this.ctx.flash?.('SWAP', by.id, b.m.x, b.m.z, home.x, home.z, ult ? FX_ULT : undefined);
    b.m.x = home.x;
    b.m.z = home.z;
    b.inside = false;
    if (b.lift) b.m.y = b.lift.base;
    b.lift = undefined;
    if (stun > 0) this.stun(b, stun, t);
  }

  /** One Hư Không strike: two hits' worth, fair for fast and slow weapons alike. */
  private critHit(p: GamePlayer): number {
    const w = this.ops.weaponOf(p);
    return Math.max(w.damage, (w.damage / Math.max(0.08, w.cooldown)) * 0.75) * 2;
  }

  // --- casting -------------------------------------------------------------------------------------

  /** A zone for the class skills (Phong Bạo vortices, Thiên Thạch fire sea). */
  addZone(kind: 'VORTEX' | 'FIREPATCH', owner: GamePlayer, x: number, z: number, r: number, seconds: number, level: number, orbit?: { around: GamePlayer; angle: number; radius: number; speed: number }, t = 0): void {
    const start = orbit ? { x: x + Math.cos(orbit.angle) * orbit.radius, z: z + Math.sin(orbit.angle) * orbit.radius } : { x, z };
    this.zones.push({ kind, e: this.spawn(kind, owner, start.x, start.z, seconds, r), owner, x: start.x, z: start.z, r, until: t + seconds, level, tick: 0, orbit });
  }

  /**
   * Returns false (nothing to do: no cooldown) or a cooldown multiplier on the shared element cooldown
   * (Thủ Thành has its own cooldowns, CASTLE_ELEMENTS).
   */
  cast(element: string, p: GamePlayer, x: number, z: number, t: number, rawX: number, rawZ: number): boolean | number {
    const info = CASTLE_ELEMENTS[element as ElementId];
    if (!info) return false;
    const r = this.castInner(element as ElementId, p, x, z, t, rawX, rawZ);
    if (r === false) return false;
    if (Math.max(1, Math.min(5, p.state.elementLevel || 1)) >= 5 && r !== 'again') {
      this.ctx.flash?.('E_ULT', p.id, p.sim.state.x, p.sim.state.z, p.sim.state.x, p.sim.state.z, elementCode(element), 0);
    }
    const base = info.cooldown / ELEMENTS[element as ElementId].cooldown;
    return r === 'again' ? 0.05 : base;
  }

  private castInner(element: ElementId, p: GamePlayer, x: number, z: number, t: number, rawX: number, rawZ: number): boolean | 'again' {
    const L = Math.max(1, Math.min(5, p.state.elementLevel || 1));
    const s = p.sim.state;
    // Aim direction: toward the cursor (also for the "self" elements).
    let dirX = rawX - s.x;
    let dirZ = rawZ - s.z;
    if (Math.hypot(dirX, dirZ) < 0.3) {
      dirX = Math.sin(s.yaw);
      dirZ = Math.cos(s.yaw);
    }
    const dLen = Math.hypot(dirX, dirZ) || 1;
    const fx = dirX / dLen;
    const fz = dirZ / dLen;
    switch (element) {
      case 'EARTH':
        this.castEarth(p, x, z, fx, fz, t, L);
        return true;
      case 'FIRE':
        this.castFire(p, rawX, rawZ, fx, fz, t, L);
        return true;
      case 'WATER':
        this.castWater(p, x, z, t, L);
        return true;
      case 'THUNDER':
        this.castThunder(p, x, z, t, L);
        return true;
      case 'WIND':
        this.castWind(p, fx, fz, t, L);
        return true;
      case 'DARK':
        this.castDark(p, x, z, t, L);
        return true;
      case 'SWAP':
        return this.castSwap(p, x, z, t, L);
      case 'CLONE':
        this.castClone(p, t, L);
        return true;
      case 'BLINK':
        return this.castBlink(p, rawX, rawZ, t, L);
      default:
        return false;
    }
  }

  // Bàn Thạch -----------------------------------------------------------------------------------------

  private pillar(p: GamePlayer, x: number, z: number, t: number, seconds: number, dmg: number, L: number): void {
    this.spawn('PILLAR', p, x, z, seconds);
    for (const b of this.within(x, z, 1.6)) {
      this.ops.damage(b, dmg, p, t, { magic: true });
      this.toss(b, 0.8, t);
    }
    if (L >= 3) {
      this.later.push({
        at: t + seconds,
        run: (now) => {
          this.burst(p, 'EARTH', x, z, 3);
          for (const b of this.within(x, z, 3)) {
            this.ops.damage(b, this.s(4), p, now, { magic: true });
            this.stun(b, 0.5, now);
          }
        },
      });
    }
  }

  private castEarth(p: GamePlayer, x: number, z: number, fx: number, fz: number, t: number, L: number): void {
    const offsets = L >= 2 ? [-2.2, 0, 2.2] : [0];
    for (const off of offsets) this.pillar(p, x - fz * off, z + fx * off, t, 4, this.s(6), L);
    if (L >= 4) {
      const r = L >= 2 ? 4 : 2.5;
      this.zones.push({ kind: 'RUBBLE', e: this.spawn('E_RUBBLE', p, x, z, 4, r), owner: p, x, z, r, until: t + 4, level: L, tick: 0 });
    }
    if (L >= 5) {
      // Địa Long Thức Tỉnh: a ridge of rock tears 15 m toward the aim, a ring of spikes at the end.
      const s = p.sim.state;
      const ex = s.x + fx * 15;
      const ez = s.z + fz * 15;
      const e = this.spawn('E_DRAGON', p, s.x, s.z, 1.2, 6);
      if (e) {
        e.x2 = ex;
        e.z2 = ez;
      }
      const hit = new Set<Mob>();
      for (let k = 1; k <= 6; k++) {
        const f = k / 6;
        const px = s.x + fx * 15 * f;
        const pz = s.z + fz * 15 * f;
        this.later.push({
          at: t + f,
          run: (now) => {
            for (const b of this.within(px, pz, 2)) {
              if (hit.has(b)) continue;
              hit.add(b);
              this.ops.damage(b, this.s(10), p, now, { magic: true });
              this.toss(b, 1, now, 3);
            }
          },
        });
      }
      this.later.push({
        at: t + 1.2,
        run: (now) => {
          this.ctx.flash?.('QUAKE', p.id, ex, ez);
          for (const b of this.within(ex, ez, 6)) {
            this.ops.damage(b, this.s(8), p, now, { magic: true });
            this.toss(b, 1, now, 3);
          }
        },
      });
    }
  }

  // Liệt Hỏa ------------------------------------------------------------------------------------------

  private castFire(p: GamePlayer, rawX: number, rawZ: number, fx: number, fz: number, t: number, L: number): void {
    const s = p.sim.state;
    const len = L >= 3 ? 8 : 6;
    const e = this.spawn('E_FLAME', p, s.x, s.z, 2, len);
    if (e) e.yaw = Math.atan2(fx, fz);
    this.zones.push({ kind: 'FLAME', e, owner: p, x: s.x, z: s.z, r: len, until: t + 2, level: L, tick: 0, dx: fx, dz: fz, len });
    if (L >= 4) {
      // Cột nham thạch: three eruptions in the flame's path when it ends.
      this.later.push({
        at: t + 2,
        run: (now) => {
          const at = p.sim.state;
          for (let k = 0; k < 3; k++) {
            const a = (this.ctx.rng() - 0.5) * 1.1;
            const d = 2.5 + this.ctx.rng() * (len - 2.5);
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            this.lava(p, at.x + (fx * ca - fz * sa) * d, at.z + (fz * ca + fx * sa) * d, now, L);
          }
        },
      });
    }
    if (L >= 5) {
      // Hỏa Sơn Phun Trào: a volcano at the cursor (at most 14 m away) throws lava for 6 s.
      const d = Math.hypot(rawX - s.x, rawZ - s.z);
      const k = d > 14 ? 14 / d : 1;
      const vx = s.x + (rawX - s.x) * k;
      const vz = s.z + (rawZ - s.z) * k;
      this.zones.push({ kind: 'VOLCANO', e: this.spawn('E_VOLCANO', p, vx, vz, 6, 8), owner: p, x: vx, z: vz, r: 8, until: t + 6, level: L, tick: t + 0.3 });
    }
  }

  /** A lava column: warning, eruption (damage + a small toss), then a burning pool. */
  private lava(p: GamePlayer, x: number, z: number, t: number, L: number): void {
    this.spawn('E_LAVA', p, x, z, 3.6, 2);
    this.later.push({
      at: t + 0.6,
      run: (now) => {
        for (const b of this.within(x, z, 2)) {
          this.ops.damage(b, this.s(12), p, now, { magic: true });
          this.ignite(b, p, now, 2.5, L);
          this.toss(b, 0.5, now, 1.5);
        }
        this.zones.push({ kind: 'FIREPATCH', e: null, owner: p, x, z, r: 2, until: now + 3, level: L, tick: 0 });
      },
    });
  }

  // Huyền Thủy ----------------------------------------------------------------------------------------

  private castWater(p: GamePlayer, x: number, z: number, t: number, L: number): void {
    const r = L >= 2 ? 3.3 : 2.5;
    this.zones.push({ kind: 'POOL', e: this.spawn('POOL', p, x, z, 5, r), owner: p, x, z, r, until: t + 5, level: L, tick: t + 2 });
    if (L >= 3 && L < 5) {
      // Bong bóng: the toughest monster near the cursor is trapped.
      const pool = this.within(x, z, 6).filter((b) => !heavy(b)).sort((a, c) => c.m.hp - a.m.hp);
      const b = pool[0];
      if (b) {
        this.hold(b, t + 2.5, t);
        const e = this.spawn('E_BUBBLE', p, b.m.x, b.m.z, 2.5, this.ops.radius(b) + 0.8);
        this.bubbles.push({ b, e, owner: p, until: t + 2.5 });
      }
    }
    if (L >= 5) {
      // Thủy Ngục: a water prison gathers everything around and holds it.
      const pr = 6;
      const zn: Zone = { kind: 'PRISON', e: this.spawn('E_PRISON', p, x, z, 4, pr), owner: p, x, z, r: pr, until: t + 4, level: L, tick: 0, held: new Set() };
      this.zones.push(zn);
      this.gather(zn, 9, t);
    }
  }

  private readonly bubbles: Array<{ b: Mob; e: ElementEffect | null; owner: GamePlayer; until: number }> = [];

  /** Thủy Ngục: pull monsters within `reach` inside and hold them till the prison ends. */
  private gather(zn: Zone, reach: number, t: number): void {
    for (const b of this.within(zn.x, zn.z, reach)) {
      if (heavy(b)) {
        b.frostUntil = Math.max(b.frostUntil, zn.until);
        b.frostMul = Math.min(b.frostMul || 1, 0.5);
        continue;
      }
      if (zn.held!.has(b)) continue;
      zn.held!.add(b);
      const a = this.ctx.rng() * Math.PI * 2;
      const d = this.ctx.rng() * zn.r * 0.45; // inside the water ball (client: 0.75 r)
      b.m.x = zn.x + Math.cos(a) * d;
      b.m.z = zn.z + Math.sin(a) * d;
      this.hold(b, zn.until, t);
    }
  }

  // Cuồng Lôi -----------------------------------------------------------------------------------------

  private bolt(x: number, z: number, by: GamePlayer, t: number, dmg: number, stun: number, r: number, charge: boolean, ult = false): Mob[] {
    const hit = this.within(x, z, r);
    const mark = ult ? FX_ULT : undefined;
    if (hit.length === 0) this.ctx.flash?.('BOLT', by.id, x, z, x, z, mark);
    for (const b of hit) {
      this.ctx.flash?.('BOLT', by.id, b.m.x, b.m.z, b.m.x, b.m.z, mark);
      this.ops.damage(b, dmg, by, t, { magic: true });
      this.stun(b, stun, t);
      if (charge) this.charge(b, by, t);
    }
    return hit;
  }

  private charge(b: Mob, by: GamePlayer, t: number): void {
    b.chargedUntil = t + 3;
    b.chargedBy = by;
  }

  private castThunder(p: GamePlayer, x: number, z: number, t: number, L: number): void {
    const hit = this.bolt(x, z, p, t, this.s(6), 1, 3.5, L >= 4);
    if (L >= 2) {
      // Chain to 3 more.
      const seen = new Set(hit);
      let from: { x: number; z: number; y: number } = hit[0] ? { x: hit[0].m.x, z: hit[0].m.z, y: this.ops.centerY(hit[0]) } : { x, z, y: 1 };
      for (let k = 0; k < 3; k++) {
        let next: Mob | null = null;
        let best = 8;
        for (const o of this.ops.alive()) {
          if (seen.has(o)) continue;
          const d = Math.hypot(o.m.x - from.x, o.m.z - from.z);
          if (d < best) {
            best = d;
            next = o;
          }
        }
        if (!next) break;
        seen.add(next);
        const ny = this.ops.centerY(next);
        this.ctx.flash?.('ZAP', p.id, from.x, from.z, next.m.x, next.m.z, from.y, ny);
        this.ops.damage(next, this.s(4), p, t, { magic: true });
        this.stun(next, 0.5, t);
        if (L >= 4) this.charge(next, p, t);
        from = { x: next.m.x, z: next.m.z, y: ny };
      }
    }
    if (L >= 3) this.zones.push({ kind: 'FIELD', e: this.spawn('FIELD', p, x, z, 4, 2.5), owner: p, x, z, r: 2.5, until: t + 4, level: L, tick: 0 });
    if (L >= 5) {
      const s = p.sim.state;
      this.zones.push({ kind: 'STORM', e: this.spawn('E_STORM', p, s.x, s.z, 5, 12), owner: p, x: s.x, z: s.z, r: 12, until: t + 5, level: L, tick: t + 0.25 });
    }
  }

  /** Cuồng Lôi 4: a weapon hit on a charged monster arcs to a neighbour. */
  onWeaponHit(b: Mob, p: GamePlayer, t: number): void {
    if ((b.chargedUntil ?? 0) <= t || t < (b.chargeNext ?? 0)) return;
    b.chargeNext = t + 0.4;
    const by = b.chargedBy ?? p;
    let next: Mob | null = null;
    let best = 6;
    for (const o of this.ops.alive()) {
      if (o === b) continue;
      const d = Math.hypot(o.m.x - b.m.x, o.m.z - b.m.z);
      if (d < best) {
        best = d;
        next = o;
      }
    }
    if (!next) return;
    this.ctx.flash?.('ZAP', by.id, b.m.x, b.m.z, next.m.x, next.m.z, this.ops.centerY(b), this.ops.centerY(next));
    this.ops.damage(next, this.s(3), by, t, { magic: true });
  }

  // Thiên Phong ---------------------------------------------------------------------------------------

  private castWind(p: GamePlayer, fx: number, fz: number, t: number, L: number): void {
    const s = p.sim.state;
    const len = 7;
    this.ctx.flash?.('E_GUST', p.id, s.x, s.z, s.x + fx * len, s.z + fz * len);
    for (const b of this.inCone(s.x, s.z, fx, fz, len, 0.7)) {
      this.ops.damage(b, this.s(3), p, t, { magic: true });
      if (!heavy(b)) {
        b.m.x += fx * (L >= 2 ? 7 : 5);
        b.m.z += fz * (L >= 2 ? 7 : 5);
      }
      if (L >= 2) this.stun(b, 1, t);
    }
    if (L >= 3 && L < 5) {
      const zn: Zone = { kind: 'VORTEX', e: this.spawn('VORTEX', p, s.x + fx * 2, s.z + fz * 2, 4, 3.5), owner: p, x: s.x + fx * 2, z: s.z + fz * 2, r: 3.5, until: t + 4, level: L, tick: 0, vx: fx * 5, vz: fz * 5, held: new Set() };
      this.zones.push(zn);
    }
    if (L >= 5) {
      const zn: Zone = { kind: 'TEMPEST', e: this.spawn('E_TEMPEST', p, s.x + fx * 3, s.z + fz * 3, 6, 7), owner: p, x: s.x + fx * 3, z: s.z + fz * 3, r: 7, until: t + 6, level: L, tick: 0, vx: fx * 3, vz: fz * 3, held: new Set() };
      this.zones.push(zn);
    }
  }

  /** A vortex / storm ends: everything it gathered is thrown up. */
  private vortexEnd(zn: Zone, t: number): void {
    if (zn.kind === 'VORTEX' && zn.level >= 4 && zn.held) {
      const caught = this.within(zn.x, zn.z, 4);
      this.burst(zn.owner, 'WIND', zn.x, zn.z, 4);
      const dmg = this.s(Math.min(15, 3 + 1.5 * caught.length));
      for (const b of caught) {
        this.ops.damage(b, dmg, zn.owner, t, { magic: true });
        this.toss(b, 0.9, t, 2.6);
      }
    } else if (zn.kind === 'TEMPEST') {
      this.burst(zn.owner, 'WIND', zn.x, zn.z, zn.r);
      for (const b of this.within(zn.x, zn.z, zn.r)) {
        this.ops.damage(b, this.s(10), zn.owner, t, { magic: true });
        this.toss(b, 1.1, t, 4);
      }
    }
  }

  // U Minh --------------------------------------------------------------------------------------------

  private castDark(p: GamePlayer, x: number, z: number, t: number, L: number): void {
    if (L >= 5) {
      // Hắc Dạ: a giant cloud — only inside it.
      const e = this.spawn('CLOUD', p, x, z, 5, 12);
      if (e) e.y1 = 1;
      this.zones.push({ kind: 'CLOUD', e, owner: p, x, z, r: 12, until: t + 5, level: L, tick: 0, night: true });
      return;
    }
    for (const b of this.within(x, z, 5)) this.confuse(b, t, 3, L);
    if (L >= 4) this.zones.push({ kind: 'CLOUD', e: this.spawn('CLOUD', p, x, z, 4, 5), owner: p, x, z, r: 5, until: t + 4, level: L, tick: t + 0.5 });
    else this.spawn('CLOUD', p, x, z, 1.2, 5);
  }

  // Càn Khôn ------------------------------------------------------------------------------------------

  private castSwap(p: GamePlayer, x: number, z: number, t: number, L: number): boolean {
    const homeStun = L >= 3 ? 1.5 : 0;
    if (L >= 5) {
      this.burst(p, 'SWAP', x, z, 10);
      for (const b of this.within(x, z, 10)) {
        if (isBoss(b.m.kind as MonsterKind)) this.stun(b, 1, t);
        else this.sendHome(b, p, t, homeStun, true);
      }
      this.ops.healGate(x, z, 0.08, p);
      return true;
    }
    const pool = this.within(x, z, L >= 2 ? 6 : 4).filter((b) => !isBoss(b.m.kind as MonsterKind)).sort((a, c) => Math.hypot(a.m.x - x, a.m.z - z) - Math.hypot(c.m.x - x, c.m.z - z));
    if (pool.length === 0 && L < 4) return false;
    for (const b of pool.slice(0, L >= 2 ? 3 : 1)) {
      this.ops.damage(b, this.s(4), p, t, { magic: true });
      if (b.m.state !== 'DIE') this.sendHome(b, p, t, homeStun);
    }
    if (L >= 4) this.zones.push({ kind: 'PORTAL', e: this.spawn('PORTAL', p, x, z, 4, 2.2), owner: p, x, z, r: 2.2, until: t + 4, level: L, tick: 0 });
    return true;
  }

  // Huyễn Ảnh -----------------------------------------------------------------------------------------

  private castClone(p: GamePlayer, t: number, L: number): void {
    const s = p.sim.state;
    const count = [1, 2, 2, 2, 4][L - 1]!;
    const seconds = L >= 3 ? 6 : 4;
    const pct = [0.4, 0.4, 0.5, 0.5, 0.6][L - 1]!;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const e = this.spawn('CLONE', p, s.x + Math.cos(a) * 1.2, s.z + Math.sin(a) * 1.2, seconds);
      if (!e) continue;
      e.y = this.ops.floorAt(e.x, e.z, s.y);
      e.yaw = s.yaw;
      this.clones.push({ e, owner: p, until: t + seconds, pct, cardFx: L >= 4, explode: L >= 5, ready: t + 0.4 + k * 0.15 });
    }
  }

  // Hư Không ------------------------------------------------------------------------------------------

  private castBlink(p: GamePlayer, rawX: number, rawZ: number, t: number, L: number): boolean | 'again' {
    const s = p.sim.state;
    const ox = s.x;
    const oz = s.z;
    if (L >= 5) {
      // Thuấn Sát: through the 5 nearest, then back where you stood.
      const targets = this.within(s.x, s.z, 10).sort((a, c) => Math.hypot(a.m.x - s.x, a.m.z - s.z) - Math.hypot(c.m.x - s.x, c.m.z - s.z)).slice(0, 5);
      if (targets.length > 0) {
        let px = s.x;
        let pz = s.z;
        const hit = this.critHit(p);
        // y2: the cut's order (1…5) — the client hangs an X on each and blows them all at once.
        let k = 0;
        for (const b of targets) {
          this.ctx.flash?.('BLINK', p.id, b.m.x, b.m.z, px, pz, FX_ULT, ++k);
          this.ops.damage(b, hit, p, t, { crit: true, weapon: true });
          px = b.m.x;
          pz = b.m.z;
        }
        this.ctx.flash?.('BLINK', p.id, ox, oz, px, pz, FX_ULT, 0);
        return true;
      }
    }
    // A monster near the cursor (and in reach): blink to it and strike.
    const target = this.within(rawX, rawZ, 3)
      .filter((b) => Math.hypot(b.m.x - s.x, b.m.z - s.z) <= 8 + this.ops.radius(b) && b.m.y < 3)
      .sort((a, c) => Math.hypot(a.m.x - rawX, a.m.z - rawZ) - Math.hypot(c.m.x - rawX, c.m.z - rawZ))[0];
    if (target) {
      const dx = s.x - target.m.x;
      const dz = s.z - target.m.z;
      const d = Math.hypot(dx, dz) || 1;
      const gap = this.ops.radius(target) + 0.7;
      s.x = target.m.x + (dx / d) * gap;
      s.z = target.m.z + (dz / d) * gap;
      this.ops.damage(target, this.critHit(p), p, t, { crit: true, weapon: true });
    } else {
      const rx = rawX - s.x;
      const rz = rawZ - s.z;
      const rl = Math.hypot(rx, rz) || 1;
      const k = Math.min(5, rl) / rl;
      s.x = ox + rx * k;
      s.z = oz + rz * k;
    }
    this.ctx.flash?.('BLINK', p.id, s.x, s.z, ox, oz);
    if (L >= 2) {
      this.burst(p, 'BLINK', s.x, s.z, 3);
      for (const b of this.within(s.x, s.z, 3)) if (b !== target) this.ops.damage(b, this.s(4), p, t, { magic: true });
    }
    if (L >= 4) {
      const e = this.spawn('E_RIFT', p, ox, oz, 3);
      if (e) {
        e.x2 = s.x;
        e.z2 = s.z;
      }
      this.zones.push({ kind: 'RIFT', e, owner: p, x: ox, z: oz, r: 1, until: t + 3, level: L, tick: 0, dx: s.x, dz: s.z });
    }
    if (L >= 3) {
      // Kết Giới: a see-through cube drops over the monsters where you land and holds them.
      const held = this.within(s.x, s.z, KET_GIOI.radius);
      if (held.length > 0) {
        this.spawn('KET_GIOI', p, s.x, s.z, KET_GIOI.seconds, KET_GIOI.radius);
        for (const b of held) b.stunUntil = Math.max(b.stunUntil, t + KET_GIOI.seconds * (isBoss(b.m.kind) ? KET_GIOI.bossMul : 1));
      }
    }
    if (L >= 3) {
      // Two blinks: the second one right after the first (cooldown starts after it).
      const again = this.blinkAgain.get(p.id) ?? 0;
      if (t >= again) {
        this.blinkAgain.set(p.id, t + 3);
        return 'again';
      }
      this.blinkAgain.delete(p.id);
    }
    return true;
  }

  // --- tick ----------------------------------------------------------------------------------------

  /** Slow factor for a walking monster standing at (x, z) (pools, cracked ground, rifts). */
  poolSlow(x: number, z: number): number {
    let k = 1;
    for (const zn of this.zones) {
      if (zn.kind === 'POOL' && Math.hypot(x - zn.x, z - zn.z) <= zn.r) k = Math.min(k, 0.6);
      else if (zn.kind === 'RUBBLE' && Math.hypot(x - zn.x, z - zn.z) <= zn.r) k = Math.min(k, 0.7);
      else if (zn.kind === 'RIFT' && this.segDist(x, z, zn) <= 1.2) k = Math.min(k, 0.6);
    }
    return k;
  }

  private segDist(x: number, z: number, zn: Zone): number {
    const dx = (zn.dx ?? zn.x) - zn.x;
    const dz = (zn.dz ?? zn.z) - zn.z;
    const len2 = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((x - zn.x) * dx + (z - zn.z) * dz) / len2));
    return Math.hypot(x - (zn.x + dx * k), z - (zn.z + dz * k));
  }

  update(dt: number, t: number, players: readonly GamePlayer[]): void {
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i]!;
      if (t < l.at) continue;
      this.later.splice(i, 1);
      l.run(t);
    }
    this.updateLifts(t);
    this.updateZones(dt, t, players);
    this.updateBubbles(t);
    this.updateFire(t);
    this.updateNight(t);
    // U Minh 2: lost monsters bite each other.
    const alive = this.ops.alive();
    for (const b of alive) {
      if (t >= b.confusedUntil || (b.darkLevel ?? 1) < 2) continue;
      const other = alive.find((o) => o !== b && Math.abs(o.m.x - b.m.x) < 2 && Math.abs(o.m.z - b.m.z) < 2);
      if (other) {
        other.m.hp = Math.max(0.01, other.m.hp - 2 * dt);
        other.m.hitAt = t;
      }
    }
    this.updateClones(dt, t);
    this.updateGhosts(dt, t);
  }

  /** Thrown-up and held monsters float; they land where they were. */
  private updateLifts(t: number): void {
    for (const b of this.lifted) {
      const l = b.lift;
      if (!l) {
        this.lifted.delete(b);
        continue;
      }
      if (t >= l.until || b.m.state === 'DIE') {
        this.lifted.delete(b);
        b.m.y = l.base;
        b.lift = undefined;
        continue;
      }
      if (l.hold) {
        const up = Math.min(1, (t - l.start) / 0.3);
        b.m.y = l.base + l.h * up + Math.sin(t * 3 + b.m.id) * 0.15;
      } else {
        const f = (t - l.start) / Math.max(0.05, l.until - l.start);
        b.m.y = l.base + 4 * l.h * f * (1 - f);
      }
    }
  }

  private updateBubbles(t: number): void {
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const bb = this.bubbles[i]!;
      if (t >= bb.until || bb.b.m.state === 'DIE') {
        this.bubbles.splice(i, 1);
        this.burst(bb.owner, 'WATER', bb.b.m.x, bb.b.m.z, 2);
        if (bb.b.m.state !== 'DIE') this.ops.damage(bb.b, this.s(8), bb.owner, t, { magic: true });
        if (bb.e) bb.e.until = t;
        continue;
      }
      if (bb.e) {
        bb.e.x = bb.b.m.x;
        bb.e.z = bb.b.m.z;
        bb.e.y = bb.b.m.y;
      }
    }
  }

  /** Liệt Hỏa 2: burning monsters set those right next to them alight. */
  private updateFire(t: number): void {
    const alive = this.ops.alive();
    for (const b of alive) {
      if (t >= b.burnUntil) {
        b.fireLevel = 0;
        b.fireStack = 0;
        continue;
      }
      if ((b.fireLevel ?? 0) < 2 || !b.burnBy || t < (b.spreadNext ?? 0)) continue;
      b.spreadNext = t + 0.5;
      for (const o of alive) {
        if (o === b || t < o.burnUntil - 1) continue;
        if (Math.hypot(o.m.x - b.m.x, o.m.z - b.m.z) > 1.5 + this.ops.radius(o)) continue;
        o.burnUntil = t + 3;
        o.burnDps = Math.max(o.burnDps, b.burnDps * 0.8);
        o.burnBy = b.burnBy;
        o.fireLevel = b.fireLevel;
      }
    }
  }

  /** Hắc Dạ: monsters that die inside the giant cloud rise as ghosts on our side. */
  private updateNight(t: number): void {
    const alive = new Set(this.ops.alive());
    for (const [b, at] of this.inNight) {
      if (alive.has(b) && b.m.state !== 'DIE') continue;
      this.inNight.delete(b);
      if (this.ghosts.filter((g) => g.owner === at.owner).length >= 5) continue;
      const e = this.spawn('E_GHOST', at.owner, at.x, at.z, 5);
      this.ghosts.push({ e, owner: at.owner, x: at.x, z: at.z, until: t + 5, ready: t + 0.5 });
    }
    for (const [b] of this.inNight) if (!alive.has(b)) this.inNight.delete(b);
    for (const zn of this.zones) {
      if (zn.kind !== 'CLOUD' || !zn.night) continue;
      for (const b of this.within(zn.x, zn.z, zn.r)) this.inNight.set(b, { owner: zn.owner, x: b.m.x, z: b.m.z });
    }
  }

  private updateGhosts(dt: number, t: number): void {
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i]!;
      if (t >= g.until) {
        this.ghosts.splice(i, 1);
        continue;
      }
      let target: Mob | null = null;
      let best = 10;
      for (const b of this.ops.alive()) {
        const d = Math.hypot(b.m.x - g.x, b.m.z - g.z);
        if (d < best) {
          best = d;
          target = b;
        }
      }
      if (!target) continue;
      const dx = target.m.x - g.x;
      const dz = target.m.z - g.z;
      if (g.e) g.e.yaw = Math.atan2(dx, dz);
      const reach = this.ops.radius(target) + 1.2;
      if (best > reach) {
        const step = Math.min(best - reach * 0.8, 6 * dt);
        g.x += (dx / best) * step;
        g.z += (dz / best) * step;
      } else if (t >= g.ready) {
        g.ready = t + 0.8;
        this.ctx.flash?.('E_GHOST_HIT', g.owner.id, g.x, g.z, target.m.x, target.m.z);
        this.ops.damage(target, this.s(4), g.owner, t, { magic: true });
      }
      if (g.e) {
        g.e.x = g.x;
        g.e.z = g.z;
      }
    }
  }

  private updateZones(dt: number, t: number, players: readonly GamePlayer[]): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zn = this.zones[i]!;
      if (t >= zn.until) {
        this.zones.splice(i, 1);
        this.zoneEnd(zn, t);
        continue;
      }
      if (zn.orbit) {
        zn.orbit.angle += dt * (zn.orbit.speed ?? 0.6);
        const c = zn.orbit.around?.sim.state;
        zn.x = (c?.x ?? 0) + Math.cos(zn.orbit.angle) * zn.orbit.radius;
        zn.z = (c?.z ?? 0) + Math.sin(zn.orbit.angle) * zn.orbit.radius;
      } else if (zn.kind === 'FLAME' || zn.kind === 'STORM') {
        // Follows the caster.
        zn.x = zn.owner.sim.state.x;
        zn.z = zn.owner.sim.state.z;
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
            this.ops.damage(b, this.s(1.5), zn.owner, t, { magic: true });
            this.stun(b, 0.3, t);
          }
          break;
        case 'POOL':
          // 2: allies in the pool heal; 4: it freezes (once) and the ice shatters.
          if (zn.level >= 2) {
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
          if (zn.level >= 4 && tick && !zn.frozen) {
            zn.frozen = true;
            if (zn.e) zn.e.y1 = 1;
            const frozen = this.within(zn.x, zn.z, zn.r);
            for (const b of frozen) {
              this.stun(b, 1.5, t);
              b.frostUntil = t + 1.5;
              b.frostMul = 0.5;
            }
            this.later.push({
              at: t + 1.5,
              run: (now) => {
                for (const b of frozen) if (b.m.state !== 'DIE') this.ops.damage(b, this.s(5), zn.owner, now, { magic: true });
                this.burst(zn.owner, 'WATER', zn.x, zn.z, zn.r);
              },
            });
          }
          break;
        case 'PRISON':
          if (!tick) break;
          zn.tick = t + 0.5;
          this.gather(zn, zn.r + 2, t);
          break;
        case 'VORTEX':
        case 'TEMPEST': {
          const pull = zn.kind === 'TEMPEST' ? 6 : 3.5;
          // Bão Táp: drawn to a ring round the eye and carried round it (not piled in the middle).
          const ring = zn.kind === 'TEMPEST' ? TEMPEST_RING : 0;
          for (const b of this.within(zn.x, zn.z, zn.r)) {
            if (heavy(b)) continue;
            zn.held?.add(b);
            let dx = zn.x - b.m.x;
            let dz = zn.z - b.m.z;
            let d = Math.hypot(dx, dz);
            if (d < 1e-3) {
              dx = 1;
              dz = 0;
              d = 1e-3;
            }
            const ux = dx / d;
            const uz = dz / d;
            const gap = d - ring;
            const step = Math.sign(gap) * Math.min(Math.abs(gap), pull * dt);
            b.m.x += ux * step + (zn.vx ?? 0) * dt;
            b.m.z += uz * step + (zn.vz ?? 0) * dt;
            if (ring > 0) {
              // Round the eye (counter-clockwise seen from above), faster near it.
              const swirl = TEMPEST_SWIRL * Math.min(1, ring / Math.max(ring, d)) * dt;
              b.m.x += -uz * swirl;
              b.m.z += ux * swirl;
            }
          }
          if (tick) {
            zn.tick = t + 0.5;
            const dmg = zn.kind === 'TEMPEST' ? 2 : 0.6;
            for (const b of this.within(zn.x, zn.z, zn.r)) this.ops.damage(b, this.s(dmg), zn.owner, t, { magic: true });
          }
          break;
        }
        case 'FIREPATCH':
          for (const b of this.within(zn.x, zn.z, zn.r)) this.ignite(b, zn.owner, t, 2, zn.level);
          break;
        case 'FLAME':
          if (!tick) break;
          zn.tick = t + 0.25;
          for (const b of this.inCone(zn.x, zn.z, zn.dx ?? 0, zn.dz ?? 1, zn.len ?? 6, 0.61)) {
            this.ops.damage(b, this.s(1), zn.owner, t, { magic: true });
            this.ignite(b, zn.owner, t, 2.5, zn.level);
          }
          break;
        case 'RUBBLE':
          if (!tick) break;
          zn.tick = t + 0.5;
          for (const b of this.within(zn.x, zn.z, zn.r)) this.ops.damage(b, this.s(1.5), zn.owner, t, { magic: true });
          break;
        case 'RIFT':
          if (!tick) break;
          zn.tick = t + 0.5;
          for (const b of this.ops.alive()) if (this.segDist(b.m.x, b.m.z, zn) <= 1.2 + this.ops.radius(b)) this.ops.damage(b, this.s(2), zn.owner, t, { magic: true });
          break;
        case 'CLOUD':
          if (!tick) break;
          zn.tick = t + 0.5;
          for (const b of this.within(zn.x, zn.z, zn.r)) this.confuse(b, t, zn.night ? 1.5 : 3, zn.level);
          break;
        case 'STORM':
          if (!tick) break;
          zn.tick = t + 0.25;
          {
            const pool = this.ops.alive().filter((b) => Math.hypot(b.m.x - zn.x, b.m.z - zn.z) < zn.r);
            const b = pool[Math.floor(this.ctx.rng() * pool.length)];
            if (b) this.bolt(b.m.x, b.m.z, zn.owner, t, this.s(5), 0.4, 1.5, zn.level >= 4, true);
          }
          break;
        case 'VOLCANO':
          if (!tick) break;
          zn.tick = t + 0.5;
          {
            const pool = this.within(zn.x, zn.z, zn.r);
            const b = this.ctx.rng() < 0.7 ? pool[Math.floor(this.ctx.rng() * pool.length)] : undefined;
            const a = this.ctx.rng() * Math.PI * 2;
            const d = 2 + this.ctx.rng() * (zn.r - 2);
            const tx = b ? b.m.x : zn.x + Math.cos(a) * d;
            const tz = b ? b.m.z : zn.z + Math.sin(a) * d;
            this.ctx.flash?.('E_LAVA_BOMB', zn.owner.id, zn.x, zn.z, tx, tz);
            const owner = zn.owner;
            const level = zn.level;
            this.later.push({
              at: t + 0.6,
              run: (now) => {
                for (const m of this.within(tx, tz, 2)) {
                  this.ops.damage(m, this.s(9), owner, now, { magic: true });
                  this.ignite(m, owner, now, 2.5, level);
                }
              },
            });
          }
          break;
        case 'PORTAL':
          if (zn.owner.state.element === 'SWAP') {
            for (const b of this.within(zn.x, zn.z, zn.r)) this.sendHome(b, zn.owner, t, zn.level >= 3 ? 1.5 : 0);
          }
          break;
      }
    }
  }

  private zoneEnd(zn: Zone, t: number): void {
    if (zn.kind === 'PRISON') {
      this.burst(zn.owner, 'WATER', zn.x, zn.z, zn.r);
      for (const b of this.within(zn.x, zn.z, zn.r + 1)) this.ops.damage(b, this.s(15), zn.owner, t, { magic: true });
      for (const b of zn.held ?? []) if (b.lift?.hold) b.lift.until = t;
    } else if (zn.kind === 'VORTEX' || zn.kind === 'TEMPEST') {
      this.vortexEnd(zn, t);
    }
  }

  /** Huyễn Ảnh: copies of the caster that fight with the caster's weapon. */
  private updateClones(dt: number, t: number): void {
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i]!;
      if (t >= c.until) {
        if (c.explode) {
          this.ctx.flash?.('EXPLODE', c.owner.id, c.e.x, c.e.z, c.e.x, c.e.z, FX_ULT);
          for (const b of this.within(c.e.x, c.e.z, 3)) this.ops.damage(b, this.s(6), c.owner, t, { magic: true });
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
