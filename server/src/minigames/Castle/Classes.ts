import { maxHpFor, parseKit, SKY_FALL, CLASSES, ELEMENT_IDS, isBoss, isClassId, type ClassId, type MonsterKind } from '@sp/shared';
import type { ElementEffect, Monster } from '@sp/shared/schema';
import type { GamePlayer, MinigameContext } from '../framework/types.ts';

/** The monster fields class code touches (Castle's MonsterBrain has them all). */
export interface ClassMob {
  m: Monster;
  stunUntil: number;
  burnUntil: number;
  burnDps: number;
  burnBy?: GamePlayer;
  frostUntil: number;
  frostMul: number;
  frostStacks: number;
  vulnerableUntil?: number;
}

export interface ClassHitOpts {
  crit?: boolean;
  magic?: boolean;
  blast?: boolean;
}

/** What the class code needs from the castle. */
export interface ClassOps {
  ctx: MinigameContext;
  alive(): ClassMob[];
  radius(b: ClassMob): number;
  centerY(b: ClassMob): number;
  /** Class damage never re-triggers weapon passives (it is "magic"). */
  damage(b: ClassMob, amount: number, by: GamePlayer, t: number, opts?: ClassHitOpts): void;
  weaponDamage(p: GamePlayer): number;
  /** Floor height under (x, z) at or below `below`. */
  floorAt(x: number, z: number, below: number): number;
  /** Cast `element` for `p` at (x, z) at `level` (no cooldown). */
  castElement(p: GamePlayer, x: number, z: number, t: number, level: number): void;
  /** An element zone from the element code (VORTEX / FIREPATCH …), optionally orbiting a player. */
  addZone(kind: 'VORTEX' | 'FIREPATCH', owner: GamePlayer, x: number, z: number, r: number, seconds: number, level: number, orbit?: { around: GamePlayer; angle: number; radius: number; speed: number }): void;
  /** A Lốc Kiếm tornado flying (dx, dz) — `element` gives it a status. */
  addTornado(owner: GamePlayer, x: number, z: number, dx: number, dz: number, damage: number, element: string): void;
  /** Fly the player toward (x, y, z) for `seconds` (like the hook). */
  dash(p: GamePlayer, x: number, y: number, z: number, seconds: number, t: number): void;
  revive(p: GamePlayer, t: number): void;
  repairNearestGate(x: number, z: number, frac: number): void;
  dropGold(x: number, z: number, value: number, t: number): void;
}

interface Zone {
  kind: 'VOLT' | 'HOLY' | 'MARK' | 'METEOR' | 'ANVIL' | 'THUNDER_AURA' | 'SHADOWS' | 'ORBS' | 'FIRE_SEA';
  owner: GamePlayer;
  x: number;
  z: number;
  r: number;
  until: number;
  next: number;
  effects: ElementEffect[];
  /** Shells left (Pháo Kích) / orb angle. */
  n: number;
}

interface Wave {
  owner: GamePlayer;
  x: number;
  z: number;
  dx: number;
  dz: number;
  left: number;
  speed: number;
  width: number;
  damage: number;
  element: string;
  hit: Set<number>;
}

interface Delayed {
  at: number;
  b: ClassMob;
  by: GamePlayer;
  dmg: number;
  crit: boolean;
  x: number;
  z: number;
}

const FIRE_SEA_DPS = 6;

/**
 * Thức Tỉnh classes in Thủ Thành: passives hook into attacks / hits / kills, skills (R) spawn
 * zones and projectiles updated here. Visuals are synced as flashes and effects the client draws.
 */
export class CastleClasses {
  private readonly ops: ClassOps;
  private readonly zones: Zone[] = [];
  private readonly waves: Wave[] = [];
  private readonly delayed: Delayed[] = [];
  private readonly counts = new Map<string, number>();
  private readonly throttle = new Map<string, number>();
  private readonly healAcc = new Map<string, number>();
  /** Pháp Sư Hủy Diệt: next free element cast. */
  private readonly archmageReady = new Map<string, number>();

  constructor(ops: ClassOps) {
    this.ops = ops;
  }

  private get ctx(): MinigameContext {
    return this.ops.ctx;
  }

  classOf(p: GamePlayer): ClassId | null {
    return isClassId(p.state.heroClass) ? p.state.heroClass : null;
  }

  private active(p: GamePlayer, t: number): boolean {
    return t < p.state.skillUntil;
  }

  private within(x: number, z: number, r: number): ClassMob[] {
    return this.ops.alive().filter((b) => Math.hypot(b.m.x - x, b.m.z - z) <= r + this.ops.radius(b));
  }

  private nearest(x: number, z: number, r: number, not?: Set<ClassMob>): ClassMob[] {
    return this.within(x, z, r)
      .filter((b) => !not?.has(b))
      .sort((a, b) => Math.hypot(a.m.x - x, a.m.z - z) - Math.hypot(b.m.x - x, b.m.z - z));
  }

  private tick(key: string, every: number, t: number): boolean {
    if (t < (this.throttle.get(key) ?? 0)) return false;
    this.throttle.set(key, t + every);
    return true;
  }

  private stun(b: ClassMob, seconds: number, t: number): void {
    b.stunUntil = Math.max(b.stunUntil, t + seconds * (isBoss(b.m.kind as MonsterKind) ? 0.3 : 1));
  }

  private burn(b: ClassMob, dps: number, by: GamePlayer, t: number, seconds = 3): void {
    b.burnUntil = t + seconds;
    b.burnDps = Math.max(b.burnDps, dps);
    b.burnBy = by;
  }

  private chill(b: ClassMob, t: number, mul = 0.5, seconds = 2): void {
    b.frostUntil = t + seconds;
    b.frostMul = Math.min(b.frostMul || 1, mul);
  }

  private push(b: ClassMob, fromX: number, fromZ: number, dist: number): void {
    if (isBoss(b.m.kind as MonsterKind)) return;
    const dx = b.m.x - fromX;
    const dz = b.m.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    b.m.x += (dx / d) * dist;
    b.m.z += (dz / d) * dist;
  }

  /** An element's status on a monster (Kiếm Sĩ Nguyên Tố waves, Phong Ấn tornadoes). */
  applyElement(element: string, b: ClassMob, by: GamePlayer, t: number, fromX: number, fromZ: number): void {
    switch (element) {
      case 'FIRE': this.burn(b, 3, by, t); break;
      case 'WATER': this.chill(b, t, 0.45, 2.5); break;
      case 'THUNDER': this.stun(b, 0.6, t); break;
      case 'EARTH': this.push(b, fromX, fromZ, 1.5); this.stun(b, 0.3, t); break;
      case 'WIND': this.push(b, fromX, fromZ, 2.5); break;
      case 'DARK': b.vulnerableUntil = Math.max(b.vulnerableUntil ?? 0, t + 3); break;
      // Càn Khôn: a little pull toward the hit; Huyễn Ảnh: a phantom echo of the hit; Hư Không: a surprise flinch.
      case 'SWAP': this.push(b, fromX, fromZ, -1.2); break;
      case 'CLONE': this.ops.damage(b, Math.max(1, this.ops.weaponDamage(by) * 0.4), by, t); break;
      case 'BLINK': this.stun(b, 0.3, t); break;
      case 'ICE': this.chill(b, t, 0.3, 2.5); break;
      default: break;
    }
  }

  // --- passives --------------------------------------------------------------------------------

  /** Damage multiplier on this player's weapon hits. */
  damageMul(p: GamePlayer, t: number): number {
    let mul = 1;
    const c = this.classOf(p);
    if (c === 'BLOOD_FIEND') {
      mul *= 1 + Math.max(0, 1 - p.state.hp / 100);
      if (this.active(p, t)) mul *= 2;
    }
    // Lò Rèn Chiến Trường: allies near an anvil.
    for (const zn of this.zones) {
      if (zn.kind !== 'ANVIL') continue;
      if (Math.hypot(p.sim.state.x - zn.x, p.sim.state.z - zn.z) <= zn.r) {
        mul *= 1.5;
        break;
      }
    }
    return mul;
  }

  /** Extra crit chance / piercing (Thần Xạ). */
  critBonus(p: GamePlayer): number {
    return this.classOf(p) === 'DEADEYE' ? 0.25 : 0;
  }

  pierces(p: GamePlayer): boolean {
    return this.classOf(p) === 'DEADEYE';
  }

  /** Hút máu multiplier (Huyết Ma Hóa). */
  vampMul(p: GamePlayer, t: number): number {
    return this.classOf(p) === 'BLOOD_FIEND' && this.active(p, t) ? 3 : 1;
  }

  /** Revive speed multiplier for whoever helps (Thánh Kỵ Sĩ). */
  reviveMul(helper: GamePlayer): number {
    return this.classOf(helper) === 'PALADIN' ? 3 : 1;
  }

  /** Rèn Vũ Khí reaches Truyền thuyết for the smith. */
  forgeCap(p: GamePlayer, normal: number): number {
    return this.classOf(p) === 'BLACKSMITH' ? normal + 1 : normal;
  }

  /** Called once per basic attack (after it resolved), aimed at yaw / pitch. */
  onAttack(p: GamePlayer, yaw: number, pitch: number, ranged: boolean, t: number): void {
    const c = this.classOf(p);
    if (!c) return;
    const s = p.sim.state;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const base = this.ops.weaponDamage(p);
    switch (c) {
      case 'ELEM_BLADE':
        this.wave(p, s.x, s.z, fx, fz, 8, 0.9, Math.max(1.5, base * 0.7), p.state.element, 1);
        break;
      case 'ARCHMAGE': {
        // Free casts: at most level 3 (the awakening is for your own cast and Thiên Tai), 1.5 s apart.
        if (p.state.element === '' || t < (this.archmageReady.get(p.id) ?? 0) || this.ctx.rng() >= 0.25) break;
        this.archmageReady.set(p.id, t + 1.5);
        const target = this.aimTarget(p, fx, fz, ranged ? 22 : 8);
        this.ops.castElement(p, target.x, target.z, t, Math.min(3, p.state.elementLevel || 1));
        break;
      }
      case 'WINDBLADE':
        if (ranged) break;
        this.ctx.flash?.('WIND_RING', p.id, s.x, s.z, s.x, s.z, s.y, 3.6);
        for (const b of this.within(s.x, s.z, 3.6)) {
          this.ops.damage(b, base * 0.45, p, t, { magic: true });
          this.push(b, s.x, s.z, 0.7);
        }
        break;
      case 'SPEAR_GOD': {
        const len = 15;
        this.ctx.flash?.('THRUST', p.id, s.x, s.z, s.x + fx * len, s.z + fz * len, s.y + 0.8, s.y + 0.8);
        for (const b of this.ops.alive()) {
          const dx = b.m.x - s.x;
          const dz = b.m.z - s.z;
          const along = dx * fx + dz * fz;
          if (along < 0 || along > len + this.ops.radius(b)) continue;
          if (Math.abs(dx * fz - dz * fx) > 0.9 + this.ops.radius(b)) continue;
          this.ops.damage(b, base * 0.6, p, t, { magic: true });
        }
        break;
      }
      default:
        break;
    }
  }

  /** Called on every weapon hit by `p` (before `b` may have died). */
  onHit(b: ClassMob, p: GamePlayer, dealt: number, crit: boolean, t: number): void {
    const c = this.classOf(p);
    if (!c) return;
    switch (c) {
      case 'VOLT_GUNNER':
        if (this.tick(`volt:${p.id}`, 0.35, t)) this.chain(b, p, 5, Math.max(1.5, this.ops.weaponDamage(p) * 0.5), t);
        break;
      case 'PALADIN': {
        const acc = (this.healAcc.get(p.id) ?? 0) + 0.8;
        const whole = Math.floor(acc);
        this.healAcc.set(p.id, acc - whole);
        if (whole <= 0) break;
        for (const o of this.ctx.players) {
          if (o.state.downed || o.state.roundState !== 'ACTIVE') continue;
          if (Math.hypot(o.sim.state.x - p.sim.state.x, o.sim.state.z - p.sim.state.z) > 6) continue;
          o.state.hp = Math.min(maxHpFor(parseKit(o.state.kit).armor), o.state.hp + whole);
        }
        break;
      }
      case 'FROST_ASSASSIN':
        // Shatter: a crit on a frozen monster kills it outright.
        if (crit && b.m.hp > 0 && t < b.stunUntil && t < b.frostUntil && !isBoss(b.m.kind as MonsterKind)) {
          this.ctx.flash?.('SHATTER', p.id, b.m.x, b.m.z);
          this.ops.damage(b, b.m.hp + 1, p, t, { magic: true, crit: true });
        }
        break;
      case 'ARTILLERY':
        if (this.tick(`pop:${p.id}`, 0.15, t)) {
          this.ctx.flash?.('POP', p.id, b.m.x, b.m.z);
          for (const o of this.within(b.m.x, b.m.z, 2.2)) this.ops.damage(o, Math.max(1, dealt * 0.4), p, t, { magic: true, blast: true });
        }
        break;
      case 'SHADOW_BLADE':
        if (crit) this.delayed.push({ at: t + 0.25, b, by: p, dmg: dealt, crit: true, x: p.sim.state.x, z: p.sim.state.z });
        break;
      case 'THUNDER_GOD': {
        const n = (this.counts.get(`tg:${p.id}`) ?? 0) + 1;
        this.counts.set(`tg:${p.id}`, n);
        if (n % 3 === 0) this.bolt(b.m.x, b.m.z, 3, Math.max(3, this.ops.weaponDamage(p) * 1.2), 0.5, p, t);
        break;
      }
      case 'FROSTFIRE': {
        const n = (this.counts.get(`ff:${p.id}`) ?? 0) + 1;
        this.counts.set(`ff:${p.id}`, n);
        this.frostFire(b, p, n % 2 === 0 ? 'ICE' : 'FIRE', dealt, t);
        break;
      }
      case 'BLACKSMITH':
        if (this.ctx.rng() < 0.1) this.ops.dropGold(b.m.x, b.m.z, 1, t);
        break;
      default:
        break;
    }
    // Lò Rèn: weapon hits of allies near an anvil set monsters on fire.
    for (const zn of this.zones) {
      if (zn.kind === 'ANVIL' && Math.hypot(p.sim.state.x - zn.x, p.sim.state.z - zn.z) <= zn.r) {
        this.burn(b, 2.5, p, t);
        break;
      }
    }
    // Vạn Ảnh: each shadow repeats the hit at half strength.
    if (c === 'SHADOW_BLADE' && this.active(p, t)) {
      for (let k = 0; k < 4; k++) this.delayed.push({ at: t + 0.12 + k * 0.06, b, by: p, dmg: dealt * 0.5, crit, x: p.sim.state.x, z: p.sim.state.z });
    }
  }

  /** A monster died to `by` (Hỏa Ngục Sứ chain). */
  onKill(b: ClassMob, by: GamePlayer, t: number): void {
    if (this.classOf(by) !== 'INFERNO' || t >= b.burnUntil) return;
    this.ctx.flash?.('POP', by.id, b.m.x, b.m.z, b.m.x, b.m.z, 0, 2);
    for (const o of this.within(b.m.x, b.m.z, 3.5)) {
      if (o === b) continue;
      this.ops.damage(o, 3, by, t, { magic: true, blast: true });
      this.burn(o, Math.max(2, b.burnDps), by, t);
    }
  }

  /** Băng Hỏa: ice then fire (or the reverse) on the same monster → Sốc Nhiệt. */
  private frostFire(b: ClassMob, p: GamePlayer, kind: 'ICE' | 'FIRE', dealt: number, t: number): void {
    const iced = t < b.frostUntil;
    const burning = t < b.burnUntil;
    if ((kind === 'FIRE' && iced) || (kind === 'ICE' && burning)) {
      b.frostUntil = 0;
      b.burnUntil = 0;
      this.ctx.flash?.('SHOCK', p.id, b.m.x, b.m.z);
      this.ops.damage(b, Math.max(4, dealt * 2), p, t, { magic: true, crit: true });
      return;
    }
    if (kind === 'ICE') this.chill(b, t, 0.5, 3);
    else this.burn(b, 2.5, p, t);
  }

  private aimTarget(p: GamePlayer, fx: number, fz: number, range: number): { x: number; z: number } {
    const s = p.sim.state;
    let best: ClassMob | null = null;
    let bestScore = Infinity;
    for (const b of this.ops.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > range) continue;
      const off = Math.abs(dx * fz - dz * fx);
      if ((dx * fx + dz * fz) < 0 || off > 3) continue;
      if (off + d * 0.1 < bestScore) {
        bestScore = off + d * 0.1;
        best = b;
      }
    }
    return best ? { x: best.m.x, z: best.m.z } : { x: s.x + fx * Math.min(range, 8), z: s.z + fz * Math.min(range, 8) };
  }

  private wave(p: GamePlayer, x: number, z: number, dx: number, dz: number, dist: number, width: number, damage: number, element: string, size: number): void {
    const speed = 22;
    const idx = ELEMENT_IDS.indexOf(element as (typeof ELEMENT_IDS)[number]);
    this.ctx.flash?.('ESLASH', p.id, x, z, x + dx * dist, z + dz * dist, idx, size);
    this.waves.push({ owner: p, x, z, dx, dz, left: dist, speed, width, damage, element, hit: new Set() });
  }

  private chain(from: ClassMob, p: GamePlayer, count: number, dmg: number, t: number): void {
    const hit = new Set<ClassMob>([from]);
    let cur = from;
    for (let k = 0; k < count; k++) {
      const next = this.nearest(cur.m.x, cur.m.z, 7, hit)[0];
      if (!next) break;
      hit.add(next);
      this.ctx.flash?.('ZAP', p.id, cur.m.x, cur.m.z, next.m.x, next.m.z, this.ops.centerY(cur), this.ops.centerY(next));
      this.ops.damage(next, dmg, p, t, { magic: true });
      this.stun(next, 0.25, t);
      cur = next;
    }
  }

  private bolt(x: number, z: number, r: number, dmg: number, stun: number, by: GamePlayer, t: number): void {
    this.ctx.flash?.('BOLT', by.id, x, z);
    for (const b of this.within(x, z, r)) {
      this.ops.damage(b, dmg, by, t, { magic: true });
      this.stun(b, stun, t);
    }
  }

  // --- skills (R) --------------------------------------------------------------------------------

  /** R: the class skill aimed at yaw / pitch. Returns false when not ready / no class. */
  skill(p: GamePlayer, yaw: number, pitch: number, t: number): boolean {
    const c = this.classOf(p);
    if (!c || p.state.downed || t < p.state.skillReady) return false;
    p.state.skillReady = t + CLASSES[c].skill.cooldown;
    const s = p.sim.state;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const base = Math.max(2, this.ops.weaponDamage(p));
    // Where the aim meets the ground (or 14 m ahead).
    const aimDist = pitch < -0.05 ? Math.min(22, (s.y + 1.2) / Math.tan(-pitch)) : 14;
    const ax = s.x + fx * aimDist;
    const az = s.z + fz * aimDist;
    switch (c) {
      case 'ELEM_BLADE':
        for (let k = -2; k <= 2; k++) {
          const a = yaw + k * 0.22;
          this.wave(p, s.x, s.z, Math.sin(a), Math.cos(a), 12, 1.6, base * 2.2, p.state.element, 2.2);
        }
        break;
      case 'ARCHMAGE': {
        const twice = (p.state.elementLevel || 1) >= 5;
        if (p.state.element === '') {
          this.bolt(ax, az, 5, base * 3, 1.5, p, t);
          break;
        }
        this.ops.castElement(p, ax, az, t, 5);
        if (twice) this.zones.push({ kind: 'MARK', owner: p, x: ax, z: az, r: 0, until: t + 0.8, next: t + 0.8, effects: [], n: -1 });
        break;
      }
      case 'WINDBLADE':
        // Phong Bạo: three vortices slashed out, circling you.
        this.ctx.flash?.('WIND_RING', p.id, s.x, s.z, s.x, s.z, s.y, 5);
        for (let k = 0; k < 3; k++) this.ops.addZone('VORTEX', p, s.x, s.z, 2.6, 6, 5, { around: p, angle: yaw + (k * Math.PI * 2) / 3, radius: 4.5, speed: 2.4 });
        break;
      case 'SPEAR_GOD':
        this.ctx.flash?.('SPEAR_DROP', p.id, ax, az);
        this.zones.push({ kind: 'MARK', owner: p, x: ax, z: az, r: 5, until: t + 0.45, next: t + 0.45, effects: [], n: -2 });
        break;
      case 'VOLT_GUNNER': {
        const e = this.ctx.spawnEffect?.('VOLT_ORB', p.id, ax, az, 4) ?? null;
        if (e) e.y = 1.4;
        this.zones.push({ kind: 'VOLT', owner: p, x: ax, z: az, r: 7, until: t + 4, next: t, effects: e ? [e] : [], n: 0 });
        break;
      }
      case 'BLOOD_FIEND':
        p.state.hp = Math.max(1, Math.round(p.state.hp * 0.7));
        p.state.skillUntil = t + 8;
        this.ctx.flash?.('BLOOD_BURST', p.id, s.x, s.z, s.x, s.z, 0, 1.5);
        this.zones.push({ kind: 'MARK', owner: p, x: 0, z: 0, r: 0, until: t + 8, next: t + 8, effects: [], n: -3 });
        break;
      case 'PALADIN': {
        const e = this.ctx.spawnEffect?.('HOLY', p.id, s.x, s.z, 6) ?? null;
        if (e) e.y2 = 8;
        this.zones.push({ kind: 'HOLY', owner: p, x: s.x, z: s.z, r: 8, until: t + 6, next: t, effects: e ? [e] : [], n: 0 });
        break;
      }
      case 'FROST_ASSASSIN': {
        const targets = this.nearest(s.x, s.z, 12).slice(0, 6);
        let px = s.x;
        let pz = s.z;
        targets.forEach((b, i) => {
          this.ctx.flash?.('BLINK', p.id, px, pz, b.m.x, b.m.z);
          px = b.m.x;
          pz = b.m.z;
          this.delayed.push({ at: t + 0.08 * (i + 1), b, by: p, dmg: base * 3, crit: true, x: px, z: pz });
          this.chill(b, t, 0.2, 3);
          this.stun(b, 2.5, t);
        });
        if (targets.length > 0) this.ctx.flash?.('BLINK', p.id, px, pz, s.x, s.z);
        break;
      }
      case 'INFERNO':
        this.ctx.flash?.('METEOR', p.id, ax, az, ax, az, 0, 7);
        this.zones.push({ kind: 'METEOR', owner: p, x: ax, z: az, r: 7, until: t + SKY_FALL, next: t + SKY_FALL, effects: [], n: 0 });
        break;
      case 'ARTILLERY': {
        const e = this.ctx.spawnEffect?.('MARK', p.id, ax, az, 4) ?? null;
        if (e) e.y2 = 8;
        this.zones.push({ kind: 'MARK', owner: p, x: ax, z: az, r: 8, until: t + 4, next: t + 2, effects: e ? [e] : [], n: 10 });
        break;
      }
      case 'SHADOW_BLADE': {
        p.state.skillUntil = t + 6;
        const effects: ElementEffect[] = [];
        for (let k = 0; k < 4; k++) {
          const e = this.ctx.spawnEffect?.('SHADOW', p.id, s.x, s.z, 6);
          if (e) effects.push(e);
        }
        this.zones.push({ kind: 'SHADOWS', owner: p, x: s.x, z: s.z, r: 0, until: t + 6, next: t, effects, n: 0 });
        break;
      }
      case 'THUNDER_GOD': {
        const dist = Math.hypot(ax - s.x, az - s.z);
        const fly = Math.min(0.6, dist / 26 + 0.1);
        this.ops.dash(p, ax, 0.2, az, fly, t);
        p.state.skillUntil = t + fly + 5;
        this.zones.push({ kind: 'THUNDER_AURA', owner: p, x: ax, z: az, r: 8, until: t + fly + 5, next: t + fly, effects: [], n: 1 });
        break;
      }
      case 'FROSTFIRE': {
        const ice = this.ctx.spawnEffect?.('ICE_ORB', p.id, s.x, s.z, 6);
        const fire = this.ctx.spawnEffect?.('FIRE_ORB', p.id, s.x, s.z, 6);
        this.zones.push({ kind: 'ORBS', owner: p, x: s.x, z: s.z, r: 3.2, until: t + 6, next: t, effects: [ice, fire].filter((e): e is ElementEffect => !!e), n: yaw });
        break;
      }
      case 'DEADEYE': {
        const eye = s.y + 1.1;
        const cp = Math.cos(pitch);
        const dx = fx * cp;
        const dy = Math.sin(pitch);
        const dz = fz * cp;
        const len = 80;
        this.ctx.flash?.('DOOMSHOT', p.id, s.x, s.z, s.x + dx * len, s.z + dz * len, eye, eye + dy * len);
        for (const b of this.ops.alive()) {
          const ox = b.m.x - s.x;
          const oy = this.ops.centerY(b) - eye;
          const oz = b.m.z - s.z;
          const along = ox * dx + oy * dy + oz * dz;
          if (along < 0 || along > len) continue;
          if (Math.hypot(ox - dx * along, oy - dy * along, oz - dz * along) > this.ops.radius(b) + 0.9) continue;
          this.ops.damage(b, base * 6, p, t, { crit: true, magic: true });
        }
        break;
      }
      case 'BLACKSMITH': {
        const e = this.ctx.spawnEffect?.('ANVIL', p.id, s.x, s.z, 8) ?? null;
        if (e) e.y2 = 6;
        this.zones.push({ kind: 'ANVIL', owner: p, x: s.x, z: s.z, r: 6, until: t + 8, next: t, effects: e ? [e] : [], n: 0 });
        this.ops.repairNearestGate(s.x, s.z, 0.2);
        break;
      }
      case 'SEALER': {
        const kinds = ['FIRE', 'ICE', 'THUNDER', 'WATER', 'WIND'];
        kinds.forEach((el, k) => {
          const a = yaw + ((k - 2) * Math.PI * 2) / 5;
          this.ops.addTornado(p, s.x, s.z, Math.sin(a), Math.cos(a), base * 1.5, el);
        });
        break;
      }
    }
    return true;
  }

  // --- tick ----------------------------------------------------------------------------------

  update(dt: number, t: number): void {
    // Delayed hits (shadows, Băng Ảnh).
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      const d = this.delayed[i]!;
      if (t < d.at) continue;
      this.delayed.splice(i, 1);
      if (d.b.m.state === 'DIE') continue;
      this.ctx.flash?.('SLASH', d.by.id, d.x, d.z, d.b.m.x, d.b.m.z);
      this.ops.damage(d.b, d.dmg, d.by, t, { magic: true, crit: d.crit });
    }
    // Flying element slashes.
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]!;
      const step = Math.min(w.left, w.speed * dt);
      w.x += w.dx * step;
      w.z += w.dz * step;
      w.left -= step;
      for (const b of this.within(w.x, w.z, w.width)) {
        if (w.hit.has(b.m.id) || b.m.y > 3) continue;
        w.hit.add(b.m.id);
        this.ops.damage(b, w.damage, w.owner, t, { magic: true });
        this.applyElement(w.element, b, w.owner, t, w.x - w.dx, w.z - w.dz);
      }
      if (w.left <= 0) this.waves.splice(i, 1);
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zn = this.zones[i]!;
      const p = zn.owner;
      const s = p.sim.state;
      const due = t >= zn.next;
      switch (zn.kind) {
        case 'VOLT':
          if (!due) break;
          zn.next = t + 0.3;
          for (const b of this.nearest(zn.x, zn.z, zn.r).slice(0, 6)) {
            this.ctx.flash?.('ZAP', p.id, zn.x, zn.z, b.m.x, b.m.z, 1.4, this.ops.centerY(b));
            this.ops.damage(b, Math.max(1.5, this.ops.weaponDamage(p) * 0.45), p, t, { magic: true });
            this.stun(b, 0.2, t);
          }
          break;
        case 'HOLY':
          for (const o of this.ctx.players) {
            if (o.state.roundState !== 'ACTIVE') continue;
            if (Math.hypot(o.sim.state.x - zn.x, o.sim.state.z - zn.z) > zn.r) continue;
            if (o.state.downed) {
              this.ops.revive(o, t);
              continue;
            }
            const acc = (this.healAcc.get(`holy:${o.id}`) ?? 0) + 8 * dt;
            const whole = Math.floor(acc);
            this.healAcc.set(`holy:${o.id}`, acc - whole);
            if (whole > 0) o.state.hp = Math.min(maxHpFor(parseKit(o.state.kit).armor), o.state.hp + whole);
          }
          for (const b of this.within(zn.x, zn.z, zn.r)) {
            this.chill(b, t, 0.5, 0.5);
            if (due) this.ops.damage(b, 3, p, t, { magic: true });
          }
          if (due) zn.next = t + 0.5;
          break;
        case 'MARK':
          if (zn.n === -1 && due) {
            // Thiên Tai, second cast.
            this.ops.castElement(p, zn.x, zn.z, t, 5);
            zn.until = t;
          } else if (zn.n === -2 && due) {
            // Thiên Thương lands.
            for (const b of this.within(zn.x, zn.z, zn.r)) {
              this.ops.damage(b, Math.max(8, this.ops.weaponDamage(p) * 3.5), p, t, { magic: true });
              this.stun(b, 2, t);
            }
            zn.until = t;
          } else if (zn.n === -3 && t >= zn.until - 0.001) {
            // Huyết Ma Hóa ends with a blood burst.
            this.ctx.flash?.('BLOOD_BURST', p.id, s.x, s.z, s.x, s.z, 0, 5);
            for (const b of this.within(s.x, s.z, 5)) this.ops.damage(b, Math.max(6, this.ops.weaponDamage(p) * 3), p, t, { magic: true });
          } else if (zn.n > 0 && due) {
            // Pháo Kích: one shell every 0.2 s.
            zn.n--;
            zn.next = t + 0.2;
            // Most shells home in on a monster inside the zone, the rest scatter.
            const inZone = this.within(zn.x, zn.z, zn.r);
            const target = inZone.length > 0 && this.ctx.rng() < 0.6 ? inZone[Math.floor(this.ctx.rng() * inZone.length)]! : null;
            const a = this.ctx.rng() * Math.PI * 2;
            const r = target ? this.ctx.rng() * 0.8 : Math.sqrt(this.ctx.rng()) * zn.r;
            const x = (target ? target.m.x : zn.x) + Math.cos(a) * r;
            const z = (target ? target.m.z : zn.z) + Math.sin(a) * r;
            this.ctx.flash?.('POP', p.id, x, z, x, z, 0, 2.6);
            for (const b of this.within(x, z, 2.6)) this.ops.damage(b, Math.max(5, this.ops.weaponDamage(p) * 1.8), p, t, { magic: true, blast: true });
            if (zn.n === 0) zn.until = t;
          }
          break;
        case 'METEOR':
          if (!due) break;
          this.ctx.flash?.('EXPLODE', p.id, zn.x, zn.z);
          for (const b of this.within(zn.x, zn.z, zn.r)) {
            this.ops.damage(b, Math.max(14, this.ops.weaponDamage(p) * 5), p, t, { magic: true });
            this.push(b, zn.x, zn.z, 2);
            this.burn(b, 4, p, t);
          }
          this.ops.addZone('FIREPATCH', p, zn.x, zn.z, 5, 5, 5);
          zn.kind = 'FIRE_SEA';
          zn.until = t + 5;
          zn.next = t;
          zn.r = 5;
          break;
        case 'FIRE_SEA':
          for (const b of this.within(zn.x, zn.z, zn.r)) this.burn(b, FIRE_SEA_DPS, p, t, 1.5);
          break;
        case 'ANVIL':
          break;
        case 'THUNDER_AURA':
          if (!due) break;
          if (zn.n === 1) {
            // Landing: the big strike.
            zn.n = 0;
            this.bolt(s.x, s.z, 6, Math.max(8, this.ops.weaponDamage(p) * 3), 2, p, t);
            this.ctx.flash?.('QUAKE', p.id, s.x, s.z);
          } else {
            const near = this.nearest(s.x, s.z, zn.r);
            const b = near[Math.floor(this.ctx.rng() * Math.min(4, near.length))];
            if (b) this.bolt(b.m.x, b.m.z, 2, Math.max(3, this.ops.weaponDamage(p) * 1.2), 0.4, p, t);
          }
          zn.next = t + 0.5;
          break;
        case 'SHADOWS':
          zn.effects.forEach((e, k) => {
            const a = t * 1.5 + (k * Math.PI) / 2;
            e.x = s.x + Math.cos(a) * 1.8;
            e.z = s.z + Math.sin(a) * 1.8;
            e.y = this.ops.floorAt(e.x, e.z, s.y);
            e.yaw = s.yaw;
          });
          break;
        case 'ORBS': {
          zn.n += dt * 3.2;
          const [ice, fire] = zn.effects;
          const pts = [0, Math.PI].map((off) => ({ x: s.x + Math.cos(zn.n + off) * zn.r, z: s.z + Math.sin(zn.n + off) * zn.r }));
          const oy = this.ops.floorAt(s.x, s.z, s.y) + 1;
          if (ice) Object.assign(ice, { x: pts[0]!.x, z: pts[0]!.z, y: oy });
          if (fire) Object.assign(fire, { x: pts[1]!.x, z: pts[1]!.z, y: oy });
          pts.forEach((pt, k) => {
            for (const b of this.within(pt.x, pt.z, 1.2)) {
              if (!this.tick(`orb:${k}:${b.m.id}`, 0.5, t)) continue;
              this.ops.damage(b, Math.max(2, this.ops.weaponDamage(p) * 0.8), p, t, { magic: true });
              this.frostFire(b, p, k === 0 ? 'ICE' : 'FIRE', Math.max(2, this.ops.weaponDamage(p)), t);
            }
          });
          break;
        }
      }
      if (t >= zn.until) this.zones.splice(i, 1);
    }
    if (this.throttle.size > 2000) this.throttle.clear();
  }

  /** New wave / round: drop running skills. */
  clear(): void {
    this.zones.length = 0;
    this.waves.length = 0;
    this.delayed.length = 0;
  }
}

