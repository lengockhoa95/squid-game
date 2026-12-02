import { KEEP, MAP, MOAT, MONSTERS, PLAYER_HP, SPECIALS as SP, TITAN, WOLF_PACK, THIEN_DE as TD, formatKit, hasAvatar, isBoss, parseKit, parseShop, sideFrame, sidePoint, type MonsterKind } from '@sp/shared';
import type { CastleState } from '@sp/shared/schema';
import type { GamePlayer, MinigameContext } from '../framework/types.ts';
import type { MonsterBrain } from './Logic.ts';

/** What the special monsters need from the castle. */
export interface SpecialHost {
  ctx: MinigameContext;
  state: CastleState;
  alive(): MonsterBrain[];
  radius(b: MonsterBrain): number;
  centerY(b: MonsterBrain): number;
  speed(b: MonsterBrain): number;
  slowAt(b: MonsterBrain): number;
  moveToward(m: MonsterBrain['m'], x: number, z: number, speed: number, dt: number): void;
  objective(b: MonsterBrain): { x: number; z: number; atTarget: boolean };
  siege(b: MonsterBrain, dps: number, dt: number, t: number): void;
  contact(b: MonsterBrain, p: GamePlayer, t: number): void;
  walker(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void;
  hurt(p: GamePlayer, amount: number, fromX: number, fromZ: number, t: number, speed: number, stun: number): void;
  breakGate(side: number, amount: number): void;
  spawn(kind: MonsterKind, t: number, hpMul: number, side: number, at?: { x: number; z: number }): MonsterBrain;
  /** Nothing solid between A and B. */
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
  /** Shrugs off every status (Bát Môn gates open). */
  immune(p: GamePlayer): boolean;
  /** Áo Choàng Tơ: webs do not stick. */
  webProof(p: GamePlayer): boolean;
  banner(text: string, t: number, seconds: number): void;
}

interface Shot {
  kind: 'ROCK' | 'BOMB';
  x: number;
  y: number;
  z: number;
  side: number;
  at: number;
  /** Bigger rocks (Cự Nhân's volleys / wall chunks). */
  radius?: number;
  damage?: number;
  gate?: number;
}

/** Titan Nhỏ: a player held up, then thrown. */
interface Grab {
  p: GamePlayer;
  by: MonsterBrain;
  throwAt: number;
}

/**
 * Quái đặc biệt: Ong Độc swarms, Đầu Lâu Bom bombers, Hồn Ma through the walls, Nhện Độc webs,
 * Khổng Lồ Một Mắt boulders, Pháp Sư Hắc Ám heals and wards, Cua Đào Hầm burrows, Yeti Húc Thành.
 */
export class CastleSpecials {
  private readonly host: SpecialHost;
  private readonly shots: Shot[] = [];
  /** Wasp poison on players: ticks left and the next tick time. */
  private readonly poison = new Map<GamePlayer, { left: number; next: number; x: number; z: number }>();
  private readonly grabs: Grab[] = [];
  /** Telegraphed strikes waiting to land (Thiên Đế). */
  private readonly strikes: Array<{ at: number; run: (t: number) => void }> = [];

  constructor(host: SpecialHost) {
    this.host = host;
  }

  /** Shake off poison, a titan's grip and a web's pull (Bát Môn). */
  cleanse(p: GamePlayer): void {
    this.poison.delete(p);
    for (let i = this.grabs.length - 1; i >= 0; i--) if (this.grabs[i]!.p === p) this.grabs.splice(i, 1);
    p.state.hookUntil = 0;
  }

  /** Runs `b`'s own AI; false = not a special (the castle's normal AI moves it). */
  update(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): boolean {
    b.sp ??= {};
    switch (b.m.kind) {
      case 'WASP': this.wasp(b, players, dt, t); return true;
      case 'SKULL': this.skull(b, players, dt, t); return true;
      case 'GHOST': this.ghost(b, players, dt, t); return true;
      case 'SPIDER': this.spider(b, players, dt, t); return true;
      case 'THROWER': this.thrower(b, players, dt, t); return true;
      case 'SHAMAN': this.shaman(b, players, dt, t); return true;
      case 'MOLE': return this.mole(b, dt, t);
      case 'TITAN_S': this.titanSmall(b, players, dt, t); return true;
      case 'WOLF_ALPHA': this.alphaHowl(b, t); return false; // howls, otherwise a normal hunter
      case 'TITAN_L': this.titanLarge(b, players, dt, t); return true;
      default: return false;
    }
  }

  /** Damage multiplier for special defences (hidden ghost, burrowed crab, the yeti's front). */
  damageMul(b: MonsterBrain, t: number, from?: { x: number; z: number }, ult = false): number {
    const m = b.m;
    if (m.state === 'BURROW') return 0;
    if (b.sp?.immune) return 0; // Thiên Đế: small, or its souls still stand
    if (m.kind === 'GHOST' && t >= (b.sp?.reveal ?? 0) && !ult) return SP.ghostHiddenMul;
    if (m.kind === 'YETI' && from && !ult) {
      const ax = from.x - m.x;
      const az = from.z - m.z;
      const ad = Math.hypot(ax, az) || 1;
      const front = Math.acos(Math.max(-1, Math.min(1, (ax * Math.sin(m.yaw) + az * Math.cos(m.yaw)) / ad)));
      if (front < SP.yetiFrontArc) return SP.yetiFrontMul;
    }
    return 1;
  }

  /** A monster just died. */
  onDeath(b: MonsterBrain, t: number): void {
    this.bossGone(b);
    if (b.m.kind === 'WOLF_ALPHA') {
      // The pack loses heart and runs.
      this.host.ctx.flash?.('HOWL', '', b.m.x, b.m.z, b.m.x, b.m.z, 0, WOLF_PACK.fleeRange * 0.5);
      for (const o of this.host.alive()) {
        if (o.m.kind !== 'WOLF' || Math.hypot(o.m.x - b.m.x, o.m.z - b.m.z) > WOLF_PACK.fleeRange) continue;
        o.fearUntil = t + WOLF_PACK.fleeSeconds;
        o.fearX = b.m.x;
        o.fearZ = b.m.z;
      }
      return;
    }
    if (b.m.kind !== 'SPIDER') return;
    for (let i = 0; i < SP.spiderlings; i++) {
      const a = (i / SP.spiderlings) * Math.PI * 2;
      const s = this.host.spawn('SPIDERLING', t, 1 + this.host.state.wave * 0.1, b.side, { x: b.m.x + Math.cos(a) * 1.2, z: b.m.z + Math.sin(a) * 1.2 });
      s.inside = b.inside;
    }
  }

  /** Projectiles landing, poison ticking. */
  tick(t: number, players: readonly GamePlayer[]): void {
    const h = this.host;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]!;
      if (t < s.at) continue;
      this.shots.splice(i, 1);
      const rock = s.kind === 'ROCK';
      const r = s.radius ?? (rock ? SP.rockRadius : SP.skullBombRadius);
      h.ctx.flash?.(rock ? 'ROCK_HIT' : 'POP', '', s.x, s.z, s.x, s.z, s.y, r);
      for (const p of players) {
        const ps = p.sim.state;
        if (Math.hypot(ps.x - s.x, ps.z - s.z) > r || Math.abs(ps.y - s.y) > 2.5) continue;
        h.hurt(p, s.damage ?? (rock ? SP.rockDamage : SP.skullBombDamage), s.x, s.z, t, rock ? SP.rockKnock : 8, 0.5);
      }
      // On the gate (or the wall right by it): the gate takes it.
      const g = sidePoint(s.side, MAP.wallOut, 0);
      if (Math.hypot(g.x - s.x, g.z - s.z) < 5) h.breakGate(s.side, s.gate ?? (rock ? SP.rockGateDamage : SP.skullGateDamage));
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const st = this.strikes[i]!;
      if (t < st.at) continue;
      this.strikes.splice(i, 1);
      st.run(t);
    }
    for (let i = this.grabs.length - 1; i >= 0; i--) {
      const gr = this.grabs[i]!;
      const ps = gr.p.state;
      const m = gr.by.m;
      if (gr.by.m.state === 'DIE' || ps.downed) {
        // The titan fell: dropped.
        this.grabs.splice(i, 1);
        ps.stunUntil = Math.min(ps.stunUntil || 0, t + 0.2);
        continue;
      }
      if (t < gr.throwAt) {
        // Held up in front of its face.
        ps.hookX = m.x + Math.sin(m.yaw) * 0.9;
        ps.hookY = m.y + 2.6;
        ps.hookZ = m.z + Math.cos(m.yaw) * 0.9;
        ps.hookUntil = t + 0.2;
        continue;
      }
      // Thrown far (toward the castle's outside, wherever it faces).
      this.grabs.splice(i, 1);
      const yaw = m.yaw + (Math.random() - 0.5) * 0.8;
      ps.hookX = m.x + Math.sin(yaw) * TITAN.throwDist;
      ps.hookY = 0.5;
      ps.hookZ = m.z + Math.cos(yaw) * TITAN.throwDist;
      ps.hookUntil = t + 0.55;
      ps.stunUntil = Math.max(ps.stunUntil || 0, t + 0.9);
      h.ctx.flash?.('TITAN_THROW', gr.p.id, m.x, m.z, ps.hookX, ps.hookZ, m.y + 2.6, 0.5);
      h.hurt(gr.p, TITAN.throwDamage, m.x, m.z, t, 0, 0);
    }
    for (const [p, ps] of this.poison) {
      if (t < ps.next) continue;
      if (p.state.downed || p.state.roundState !== 'ACTIVE' || ps.left <= 0) {
        this.poison.delete(p);
        continue;
      }
      ps.left--;
      ps.next = t + 1;
      h.hurt(p, SP.waspPoison, ps.x, ps.z, t, 0, 0);
    }
  }

  /** A boulder (Cự Nhân's volleys and wall chunks use bigger ones): lands after `flight`. */
  throwRock(fromX: number, fromZ: number, top: number, tx: number, ty: number, tz: number, side: number, t: number, flight: number, opts: { radius?: number; damage?: number; gate?: number; kind?: string } = {}): void {
    this.shots.push({ kind: 'ROCK', x: tx, y: ty, z: tz, side: this.sideOf(tx, tz, side), at: t + flight, radius: opts.radius, damage: opts.damage, gate: opts.gate });
    this.host.ctx.flash?.(opts.kind ?? 'ROCK_THROW', '', fromX, fromZ, tx, tz, top, ty);
  }

  /** Is this player held by a titan right now? */
  held(p: GamePlayer): boolean {
    return this.grabs.some((g) => g.p === p);
  }

  // --- kinds -----------------------------------------------------------------------------------

  /** Sói Đầu Đàn: howls now and then — the pack around it runs faster for a while. */
  private alphaHowl(b: MonsterBrain, t: number): void {
    b.sp!.howlAt ??= t + 2;
    if (t < b.sp!.howlAt) return;
    b.sp!.howlAt = t + WOLF_PACK.howlEvery;
    this.host.ctx.flash?.('HOWL', '', b.m.x, b.m.z, b.m.x, b.m.z, 0, WOLF_PACK.howlRange * 0.5);
    for (const o of this.host.alive()) {
      if ((o.m.kind !== 'WOLF' && o !== b) || Math.hypot(o.m.x - b.m.x, o.m.z - b.m.z) > WOLF_PACK.howlRange) continue;
      o.sp = { ...(o.sp ?? {}), howl: t + WOLF_PACK.howlSeconds };
    }
  }

  /**
   * Thiên Đế (final boss): floats a little above the ground with twin swords. Telegraphed sweeps in
   * front and sword-energy waves; phase 2 Kiếm Trận and blinking; phase 3 cross slam and circling swords.
   */
  thienDe(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    b.sp ??= {};
    const sp = b.sp;
    const phase = m.phase || 1;
    const rush = phase >= 3 ? 0.65 : phase >= 2 ? 0.8 : 1;
    m.y = TD.hover + Math.sin(t * 1.6) * 0.3;
    if (this.tdIntro(b, t)) return;
    const alive = players.filter((p) => !p.state.downed);
    let prey: GamePlayer | null = null;
    let best = 99;
    for (const p of alive) {
      const d = Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z);
      if (d < best) {
        best = d;
        prey = p;
      }
    }
    const hit = (p: GamePlayer, dmg: number, fx: number, fz: number, knock: number): void => h.hurt(p, dmg, fx, fz, t, knock, 0.6);
    // Phase 3: phantom swords circling it cut whoever is close.
    if (phase >= 3) {
      if (!sp.orbit) {
        sp.orbit = 1;
        const e = h.ctx.spawnEffect?.('TD_ORBIT', '', m.x, m.z, 600);
        if (e) e.y2 = TD.orbitRadius;
        this.tdOrbit.set(b, e ?? null);
      }
      const e = this.tdOrbit.get(b);
      if (e) {
        e.x = m.x;
        e.z = m.z;
        e.y = m.y;
      }
      if (t >= (sp.orbitHit ?? 0)) {
        sp.orbitHit = t + 0.5;
        for (const p of alive) if (Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < TD.orbitRadius + 0.5) hit(p, TD.orbitDps * 0.5, m.x, m.z, 6);
      }
    }
    if (t < (sp.busy ?? 0)) {
      m.state = 'ATTACK';
      return;
    }
    sp.sweep ??= t + 2;
    sp.wave ??= t + 3;
    sp.rain ??= t + 4;
    sp.blink ??= t + 6;
    sp.cross ??= t + 5;
    // Phase 3: cross slam — two long lines through it light up, then strike.
    if (phase >= 3 && t >= sp.cross) {
      sp.cross = t + TD.crossEvery * rush;
      sp.busy = t + TD.crossWind + 0.3;
      const cx = m.x;
      const cz = m.z;
      const a0 = prey ? Math.atan2(prey.sim.state.x - cx, prey.sim.state.z - cz) : m.yaw;
      h.ctx.flash?.('TD_CROSS', '', cx, cz, cx + Math.sin(a0) * TD.crossLen, cz + Math.cos(a0) * TD.crossLen, TD.crossWind, TD.crossWidth);
      this.strikes.push({
        at: t + TD.crossWind,
        run: () => {
          for (const p of players) {
            if (p.state.downed) continue;
            const dx = p.sim.state.x - cx;
            const dz = p.sim.state.z - cz;
            for (const a of [a0, a0 + Math.PI / 2]) {
              const fx = Math.sin(a);
              const fz = Math.cos(a);
              if (Math.abs(dx * fx + dz * fz) <= TD.crossLen && Math.abs(dx * fz - dz * fx) <= TD.crossWidth) {
                hit(p, TD.crossDamage, cx, cz, 14);
                break;
              }
            }
          }
        },
      });
      return;
    }
    // Phase 2+: Kiếm Trận — spots under players are marked, then swords rain on them.
    if (phase >= 2 && t >= sp.rain && alive.length > 0) {
      sp.rain = t + TD.rainEvery * rush;
      const spots: Array<{ x: number; y: number; z: number }> = [];
      for (let k = 0; k < TD.rainSpots; k++) {
        const p = alive[k % alive.length]!;
        const j = k < alive.length ? 0 : 2.5;
        const a = Math.random() * Math.PI * 2;
        spots.push({ x: p.sim.state.x + Math.cos(a) * j, y: p.sim.state.y, z: p.sim.state.z + Math.sin(a) * j });
      }
      for (const s0 of spots) {
        const e = h.ctx.spawnEffect?.('MARK', '', s0.x, s0.z, TD.rainWind);
        if (e) {
          e.y = s0.y;
          e.y2 = TD.rainRadius;
        }
      }
      this.strikes.push({
        at: t + TD.rainWind,
        run: () => {
          for (const s0 of spots) {
            h.ctx.flash?.('SWORD_RAIN', '', s0.x, s0.z, s0.x, s0.z, s0.y, TD.rainRadius);
            for (const p of players) {
              if (!p.state.downed && Math.hypot(p.sim.state.x - s0.x, p.sim.state.z - s0.z) < TD.rainRadius && Math.abs(p.sim.state.y - s0.y) < 2.5) hit(p, TD.rainDamage, s0.x, s0.z, 8);
            }
          }
        },
      });
    }
    // Phase 2+: blink next to a player.
    if (phase >= 2 && t >= sp.blink && prey && best > 9) {
      sp.blink = t + TD.blinkEvery * rush;
      const ps = prey.sim.state;
      const a = Math.random() * Math.PI * 2;
      const nx = ps.x + Math.cos(a) * 5;
      const nz = ps.z + Math.sin(a) * 5;
      h.ctx.flash?.('BLINK', '', m.x, m.z, nx, nz);
      m.x = nx;
      m.z = nz;
      b.inside = Math.max(Math.abs(nx), Math.abs(nz)) < MAP.wallIn;
      sp.busy = t + 0.5;
      return;
    }
    // Twin-sword sweep (telegraphed) at whoever is in front within reach.
    if (prey && best < TD.sweepRadius && t >= sp.sweep) {
      sp.sweep = t + TD.sweepEvery * rush;
      sp.busy = t + TD.sweepWind + 0.35;
      const yaw = Math.atan2(prey.sim.state.x - m.x, prey.sim.state.z - m.z);
      m.yaw = yaw;
      const cx = m.x;
      const cz = m.z;
      h.ctx.flash?.('TD_SWEEP_WARN', '', cx, cz, cx + Math.sin(yaw) * TD.sweepRadius, cz + Math.cos(yaw) * TD.sweepRadius, TD.sweepWind, TD.sweepRadius);
      this.strikes.push({
        at: t + TD.sweepWind,
        run: () => {
          h.ctx.flash?.('TD_SWEEP', '', cx, cz, cx + Math.sin(yaw) * TD.sweepRadius, cz + Math.cos(yaw) * TD.sweepRadius, m.y, TD.sweepRadius);
          for (const p of players) {
            if (p.state.downed) continue;
            const dx = p.sim.state.x - cx;
            const dz = p.sim.state.z - cz;
            const d = Math.hypot(dx, dz);
            if (d > TD.sweepRadius || Math.abs(p.sim.state.y - m.y) > 4) continue;
            const ang = Math.acos(Math.max(-1, Math.min(1, (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1))));
            if (ang < TD.sweepArc) hit(p, TD.sweepDamage, cx, cz, TD.sweepKnock);
          }
        },
      });
      return;
    }
    // Sword-energy waves at the farthest players.
    if (t >= sp.wave && alive.length > 0) {
      sp.wave = t + TD.waveEvery * rush;
      const far = [...alive].sort((a, c) => Math.hypot(c.sim.state.x - m.x, c.sim.state.z - m.z) - Math.hypot(a.sim.state.x - m.x, a.sim.state.z - m.z)).slice(0, phase >= 2 ? 3 : 2);
      for (const p of far) {
        const a = Math.atan2(p.sim.state.x - m.x, p.sim.state.z - m.z);
        const fx = Math.sin(a);
        const fz = Math.cos(a);
        h.ctx.flash?.('ESLASH', '', m.x, m.z, m.x + fx * TD.waveLen, m.z + fz * TD.waveLen, -1, 3);
        for (const o of players) {
          if (o.state.downed) continue;
          const dx = o.sim.state.x - m.x;
          const dz = o.sim.state.z - m.z;
          const along = dx * fx + dz * fz;
          if (along > 0 && along < TD.waveLen && Math.abs(dx * fz - dz * fx) < TD.waveWidth && h.los(m.x, m.y + 1, m.z, o.sim.state.x, o.sim.state.y + 1, o.sim.state.z)) hit(o, TD.waveDamage, m.x, m.z, 6);
        }
      }
    }
    // Otherwise drift toward the nearest player, or the gate / keep.
    m.state = 'WALK';
    if (prey && best > 3) h.moveToward(m, prey.sim.state.x, prey.sim.state.z, h.speed(b), dt);
    else if (!prey) {
      const goal = h.objective(b);
      if (goal.atTarget) h.siege(b, MONSTERS.THIEN_DE.gateDps, dt, t);
      else h.moveToward(m, goal.x, goal.z, h.speed(b), dt);
    }
  }

  private readonly tdOrbit = new Map<MonsterBrain, import('@sp/shared/schema').ElementEffect | null>();
  /** Thiên Đế's Hồn Pháp Tướng (it takes no damage while any stands). */
  private readonly tdSouls = new Map<MonsterBrain, MonsterBrain[]>();

  /**
   * Thiên Đế coming in: small and untouchable; then everyone floats round it while it takes every
   * Pháp Tướng for good; then it grows giant, its souls circling it. True while it does nothing else.
   */
  private tdIntro(b: MonsterBrain, t: number): boolean {
    const h = this.host;
    const m = b.m;
    const sp = b.sp!;
    if (sp.born === undefined) {
      sp.born = t;
      h.banner('☯ THIÊN ĐẾ ÁP CHẾ — không bay, đánh chậm ½, sát thương −20%, chạy chậm −30%!', t, 3.5);
    }
    const age = t - sp.born;
    const people = h.ctx.players.filter((p) => p.state.roundState === 'ACTIVE' && !p.state.downed);
    if (age < TD.introTiny + TD.introHold) {
      sp.immune = 1;
      m.elite = 'TINY';
      m.state = 'ATTACK';
      if (age < TD.introTiny) return true;
      if (!sp.held) {
        // Everyone is drawn up to it, and every Pháp Tướng is torn away into it.
        sp.held = 1;
        h.ctx.flash?.('TD_PULL', '', m.x, m.z, m.x, m.z, m.y, TD.holdRadius);
        let taken = 0;
        for (const p of h.ctx.players) {
          if (p.state.roundState !== 'ACTIVE') continue;
          const kit = parseKit(p.state.kit);
          // Everyone who could wear a Pháp Tướng loses it for good — the one holding the top weapon now,
          // and also one who carries it in the bag and would otherwise get it back by switching weapons.
          const bagTop = parseShop(p.state.bag).some((b) => b !== null && b.weapon !== 'FIST' && hasAvatar(b.tier, kit.armor, kit.lost));
          if (kit.lost || (!bagTop && (p.state.weapon === 'FIST' || !hasAvatar(p.state.weaponTier, kit.armor, kit.lost)))) continue;
          kit.lost = 1;
          p.state.kit = formatKit(kit);
          taken++;
          h.ctx.flash?.('TD_STEAL', p.id, p.sim.state.x, p.sim.state.z, m.x, m.z, p.sim.state.y + 2, m.y + 3);
        }
        sp.taken = taken;
        h.banner(taken > 0 ? `☯ THIÊN ĐẾ ĐOẠT ${taken} PHÁP TƯỚNG!` : '☯ THIÊN ĐẾ GIÁNG LÂM!', t, 3);
      }
      // Floating round it in a slow ring.
      people.forEach((p, i) => {
        if (h.immune(p)) return;
        const a = (i / Math.max(1, people.length)) * Math.PI * 2 + age * 0.6;
        p.state.hookX = m.x + Math.cos(a) * TD.holdRadius;
        p.state.hookY = m.y + TD.holdLift;
        p.state.hookZ = m.z + Math.sin(a) * TD.holdRadius;
        p.state.hookUntil = t + 0.3;
        p.state.stunUntil = Math.max(p.state.stunUntil || 0, t + 0.3);
      });
      return true;
    }
    if (!sp.grown) {
      // It grows giant; the souls of the Pháp Tướng it took circle it.
      sp.grown = 1;
      m.elite = '';
      for (const p of people) p.state.hookUntil = Math.min(p.state.hookUntil || 0, t);
      h.ctx.flash?.('TD_GROW', '', m.x, m.z, m.x, m.z, m.y, 9);
      const n = Math.max(TD.soulsMin, sp.taken ?? 0);
      const souls: MonsterBrain[] = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const s = h.spawn('GHOST', t, 1, b.side, { x: m.x + Math.cos(a) * TD.soulRadius, z: m.z + Math.sin(a) * TD.soulRadius });
        s.m.maxHp = s.m.hp = Math.round(m.maxHp * TD.soulHp);
        s.m.elite = 'SOUL';
        s.sp = { ...(s.sp ?? {}), reveal: Number.MAX_SAFE_INTEGER, soul: 1 };
        souls.push(s);
      }
      this.tdSouls.set(b, souls);
      h.banner(`☯ Phá ${n} Hồn Pháp Tướng thì Thiên Đế mới mất máu!`, t, 3.5);
    }
    const souls = (this.tdSouls.get(b) ?? []).filter((s) => s.m.state !== 'DIE' && s.m.hp > 0);
    this.tdSouls.set(b, souls);
    souls.forEach((s, k) => {
      const a = (k / souls.length) * Math.PI * 2 + t * TD.soulSpin;
      s.m.x = m.x + Math.cos(a) * TD.soulRadius;
      s.m.z = m.z + Math.sin(a) * TD.soulRadius;
      s.m.y = m.y + 2.5;
      s.m.yaw = a + Math.PI;
      s.stunUntil = t + 1; // they only circle
    });
    if (sp.immune && souls.length === 0) {
      sp.immune = 0;
      h.ctx.flash?.('TD_GROW', '', m.x, m.z, m.x, m.z, m.y, 5);
      h.banner('☯ Hồn Pháp Tướng đã vỡ — Thiên Đế mất hộ thể!', t, 3);
    }
    return false;
  }

  /** Run `run` at time `at` (telegraphed boss attacks). */
  schedule(at: number, run: (t: number) => void): void {
    this.strikes.push({ at, run });
  }

  /** A monster died: stop its lingering effects. */
  bossGone(b: MonsterBrain): void {
    const e = this.tdOrbit.get(b);
    if (e) e.until = 0;
    this.tdOrbit.delete(b);
  }

  /** Titan Nhỏ: runs at players in packs, grabs one, lifts and throws them far. */
  private titanSmall(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    if (this.grabs.some((g) => g.by === b)) {
      m.state = 'ATTACK';
      return;
    }
    let prey: GamePlayer | null = null;
    let best = 30;
    for (const p of players) {
      const s = p.sim.state;
      if (p.state.downed || this.held(p) || Math.abs(s.y - m.y) > 2) continue;
      const d = Math.hypot(s.x - m.x, s.z - m.z);
      if (d < best) {
        best = d;
        prey = p;
      }
    }
    if (!prey) {
      h.walker(b, players, dt, t);
      return;
    }
    const ps = prey.sim.state;
    m.state = 'WALK';
    if (best > h.radius(b) + 0.4) h.moveToward(m, ps.x, ps.z, h.speed(b) * h.slowAt(b), dt);
    else m.yaw = Math.atan2(ps.x - m.x, ps.z - m.z);
    if (best < TITAN.grabReach + h.radius(b) && t >= (b.sp!.grab ?? 0) && !h.immune(prey)) {
      b.sp!.grab = t + TITAN.grabEvery;
      prey.state.stunUntil = Math.max(prey.state.stunUntil || 0, t + TITAN.liftSeconds + 0.3);
      this.grabs.push({ p: prey, by: b, throwAt: t + TITAN.liftSeconds });
      h.ctx.flash?.('GRAB', prey.id, m.x, m.z, ps.x, ps.z);
    } else if (best < h.radius(b) + 0.8) h.contact(b, prey, t);
  }

  /** Titan Lớn: marches on the gate; stomps when players crowd its feet. */
  private titanLarge(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    const r = TITAN.stompRadius * (b.elite === 'GIANT' ? 1.5 : 1);
    const atFeet = players.filter((p) => !p.state.downed && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < r && p.sim.state.y < m.y + 2);
    if (atFeet.length > 0 && t >= (b.sp!.stomp ?? t + 0.6)) {
      b.sp!.stomp = t + TITAN.stompEvery * (m.enraged ? 0.6 : 1);
      m.state = 'ATTACK';
      h.ctx.flash?.('QUAKE', '', m.x, m.z);
      h.ctx.flash?.('SMASH', '', m.x, m.z);
      for (const p of atFeet) h.hurt(p, TITAN.stompDamage, m.x, m.z, t, TITAN.stompKnock, 0.8);
      return;
    }
    b.sp!.stomp ??= t + 1;
    const goal = h.objective(b);
    if (goal.atTarget) h.siege(b, MONSTERS.TITAN_L.gateDps * (b.elite ? 1.5 : 1), dt, t);
    else {
      m.state = 'WALK';
      h.moveToward(m, goal.x, goal.z, h.speed(b) * h.slowAt(b), dt);
    }
  }

  /** Ong Độc: dart at the nearest player at their height, sting (poison). */
  private wasp(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    let prey: GamePlayer | null = null;
    let best = 60;
    for (const p of players) {
      const d = Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z);
      if (!p.state.downed && d < best) {
        best = d;
        prey = p;
      }
    }
    // Buzz around (a little wobble so a swarm spreads out).
    const wob = Math.sin(t * 6 + m.id * 1.7) * 0.8;
    if (!prey) {
      const goal = h.objective(b);
      m.y = MONSTERS.WASP.fly + wob * 0.3;
      if (goal.atTarget) h.siege(b, 1, dt, t);
      else h.moveToward(m, goal.x, goal.z, h.speed(b), dt);
      return;
    }
    const ps = prey.sim.state;
    m.state = 'FLY';
    m.y += (ps.y + 1.2 + wob * 0.3 - m.y) * Math.min(1, dt * 4);
    if (best > 0.7) h.moveToward(m, ps.x + Math.cos(m.id) * wob, ps.z + Math.sin(m.id) * wob, h.speed(b), dt);
    if (t >= b.hitReady && best < 1.1 && Math.abs(ps.y + 1 - m.y) < 1.6 && h.los(m.x, m.y, m.z, ps.x, ps.y + 1, ps.z)) {
      b.hitReady = t + 1.4;
      m.state = 'ATTACK';
      h.hurt(prey, PLAYER_HP.hit.WASP, m.x, m.z, t, 2, 0);
      const cur = this.poison.get(prey);
      if (!h.immune(prey)) this.poison.set(prey, { left: Math.max(cur?.left ?? 0, SP.waspPoisonTicks), next: cur?.next ?? t + 1, x: m.x, z: m.z });
    }
  }

  /** Đầu Lâu Bom: fly over a target (a player on the walls, else the gate) and drop a bomb. */
  private skull(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    // Cruises high, swoops low (in reach of swords) to bomb and while pulling away.
    const low = t < (b.sp!.retreat ?? 0) || (b.sp!.near ?? 0) > 0;
    m.y += ((low ? 2.4 : MONSTERS.SKULL.fly) + Math.sin(t * 2 + m.id) * 0.3 - m.y) * Math.min(1, dt * 2);
    let tx: number;
    let tz: number;
    let ty = 0;
    let onWall: GamePlayer | null = null;
    let best = 30;
    for (const p of players) {
      const s = p.sim.state;
      const d = Math.hypot(s.x - m.x, s.z - m.z);
      if (!p.state.downed && s.y > 2.5 && d < best) {
        best = d;
        onWall = p;
      }
    }
    if (onWall) {
      tx = onWall.sim.state.x;
      tz = onWall.sim.state.z;
      ty = onWall.sim.state.y;
    } else {
      const g = (h.state.gates[b.side] ?? 0) > 0 ? sidePoint(b.side, MAP.wallOut, b.lane * 0.3) : sidePoint(b.side, KEEP.lowHalf + 1, 0);
      tx = g.x;
      tz = g.z;
    }
    const d = Math.hypot(tx - m.x, tz - m.z);
    m.state = 'FLY';
    if (t < (b.sp!.retreat ?? 0)) {
      // Swing out and come round again.
      h.moveToward(m, m.x + (m.x - tx), m.z + (m.z - tz), h.speed(b), dt);
      return;
    }
    b.sp!.near = d < 6 ? 1 : 0;
    if (d > 0.8) h.moveToward(m, tx, tz, h.speed(b), dt);
    if (d < 1.6 && t >= (b.sp!.bomb ?? 0)) {
      b.sp!.bomb = t + SP.skullBombEvery;
      b.sp!.retreat = t + 1.6;
      m.state = 'ATTACK';
      const side = this.sideOf(tx, tz, b.side);
      this.shots.push({ kind: 'BOMB', x: tx, y: ty, z: tz, side, at: t + SP.skullBombFall });
      h.ctx.flash?.('BOMB_DROP', '', m.x, m.z, tx, tz, m.y, ty);
    }
  }

  /** Hồn Ma: float straight to a player through the walls; it shows itself (and can be hurt) to attack. */
  private ghost(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    let prey: GamePlayer | null = null;
    let best = 80;
    for (const p of players) {
      const d = Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z);
      if (!p.state.downed && d < best) {
        best = d;
        prey = p;
      }
    }
    const revealed = t < (b.sp!.reveal ?? 0);
    if (Math.max(Math.abs(m.x), Math.abs(m.z)) < MAP.wallIn) b.inside = true;
    if (!prey) {
      // Haunt the keep.
      const k = KEEP.lowHalf + h.radius(b);
      const a = Math.atan2(m.z, m.x);
      const kx = Math.cos(a) * k * 1.2;
      const kz = Math.sin(a) * k * 1.2;
      m.y = MONSTERS.GHOST.fly;
      if (Math.hypot(kx - m.x, kz - m.z) > 0.5) {
        m.state = revealed ? 'ATTACK' : 'WALK';
        h.moveToward(m, kx, kz, h.speed(b), dt);
      } else {
        b.sp!.reveal = t + 1;
        b.inside = true;
        h.siege(b, MONSTERS.GHOST.gateDps, dt, t);
      }
      return;
    }
    const ps = prey.sim.state;
    m.y += (ps.y + MONSTERS.GHOST.fly - m.y) * Math.min(1, dt * 3);
    if (best < SP.ghostRevealRange) b.sp!.reveal = Math.max(b.sp!.reveal ?? 0, t + SP.ghostReveal);
    m.state = t < (b.sp!.reveal ?? 0) ? 'ATTACK' : 'WALK';
    if (best > h.radius(b) + 0.3) h.moveToward(m, ps.x, ps.z, h.speed(b) * (revealed ? 0.6 : 1), dt);
    if (revealed) h.contact(b, prey, t);
  }

  /** Nhện Độc: a normal walker that webs players in reach (pulled in, stuck for a moment). */
  private spider(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    if (t < (b.sp!.busy ?? 0)) {
      m.state = 'ATTACK';
      return;
    }
    b.sp!.web ??= t + 1.5;
    if (t >= b.sp!.web) {
      let target: GamePlayer | null = null;
      let best: number = SP.webRange;
      for (const p of players) {
        const s = p.sim.state;
        const d = Math.hypot(s.x - m.x, s.z - m.z);
        if (p.state.downed || d < 2.5 || d > best || s.y > 7 || t < p.state.stunUntil || h.immune(p) || h.webProof(p)) continue;
        if (!h.los(m.x, h.centerY(b), m.z, s.x, s.y + 1, s.z)) continue; // web can't pass walls
        best = d;
        target = p;
      }
      if (target) {
        const s = target.sim.state;
        b.sp!.web = t + SP.webEvery;
        b.sp!.busy = t + 0.6;
        m.yaw = Math.atan2(s.x - m.x, s.z - m.z);
        h.ctx.flash?.('WEB', '', m.x, m.z, s.x, s.z, h.centerY(b), s.y + 1);
        // Reeled in to just in front of the spider, then stuck in the web.
        const fx = Math.sin(m.yaw);
        const fz = Math.cos(m.yaw);
        target.state.hookX = m.x + fx * 1.6;
        target.state.hookY = m.y + 0.1;
        target.state.hookZ = m.z + fz * 1.6;
        target.state.hookUntil = t + SP.webPull;
        target.state.stunUntil = Math.max(target.state.stunUntil || 0, t + SP.webPull + SP.webRoot);
        h.ctx.spawnEffect?.('COCOON', target.id, s.x, s.z, SP.webPull + SP.webRoot);
        return;
      }
      b.sp!.web = t + 1;
    }
    h.walker(b, players, dt, t);
  }

  /** Khổng Lồ Một Mắt: stops out of reach and lobs boulders at wall-top players or the gate. */
  private thrower(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    // Someone came to fight it: punch.
    for (const p of players) {
      if (!p.state.downed && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < h.radius(b) + 1) {
        m.yaw = Math.atan2(p.sim.state.x - m.x, p.sim.state.z - m.z);
        h.contact(b, p, t);
      }
    }
    const gateUp = (h.state.gates[b.side] ?? 0) > 0;
    const { r } = sideFrame(b.side, m.x, m.z);
    if (!gateUp || b.inside) {
      h.walker(b, players, dt, t);
      return;
    }
    if (r > MAP.wallOut + SP.throwStand) {
      const goal = h.objective(b);
      m.state = 'WALK';
      h.moveToward(m, goal.x, goal.z, h.speed(b) * h.slowAt(b), dt);
      return;
    }
    b.sp!.throw ??= t + 1;
    if (t < b.sp!.throw) {
      m.state = t < (b.sp!.anim ?? 0) ? 'ATTACK' : 'IDLE';
      return;
    }
    let tx: number;
    let ty = 0;
    let tz: number;
    let best: number = SP.throwRange;
    let target: GamePlayer | null = null;
    for (const p of players) {
      const s = p.sim.state;
      const d = Math.hypot(s.x - m.x, s.z - m.z);
      if (!p.state.downed && s.y > 2.5 && d < best) {
        best = d;
        target = p;
      }
    }
    if (target) {
      tx = target.sim.state.x;
      ty = target.sim.state.y;
      tz = target.sim.state.z;
    } else {
      const g = sidePoint(b.side, MAP.wallOut, b.lane * 0.5);
      tx = g.x;
      tz = g.z;
      ty = 0;
    }
    b.sp!.throw = t + SP.throwEvery * (m.enraged ? 0.6 : 1);
    b.sp!.anim = t + 0.7;
    m.state = 'ATTACK';
    m.yaw = Math.atan2(tx - m.x, tz - m.z);
    const top = m.y + 3.4 * (b.elite === 'GIANT' ? 1.8 : 1);
    this.shots.push({ kind: 'ROCK', x: tx, y: ty, z: tz, side: this.sideOf(tx, tz, b.side), at: t + SP.throwFlight });
    h.ctx.flash?.('ROCK_THROW', '', m.x, m.z, tx, tz, top, ty);
  }

  /** Pháp Sư Hắc Ám: hangs back behind its friends, healing and warding them. */
  private shaman(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.host;
    const m = b.m;
    b.sp!.heal ??= t + 2;
    if (t >= b.sp!.heal) {
      b.sp!.heal = t + SP.healEvery;
      b.sp!.anim = t + 0.8;
      const near = h.alive().filter((o) => Math.hypot(o.m.x - m.x, o.m.z - m.z) < SP.healRange);
      if (near.length > 1) {
        m.state = 'ATTACK';
        h.ctx.flash?.('HEAL_PULSE', '', m.x, m.z, m.x, m.z, m.y, SP.healRange);
        for (const o of near) {
          const frac = isBoss(o.m.kind) ? 0.04 : SP.healFrac;
          o.m.hp = Math.min(o.m.maxHp, o.m.hp + o.m.maxHp * frac);
          if (!isBoss(o.m.kind)) o.ward = Math.max(o.ward ?? 0, o.m.maxHp * SP.wardFrac);
        }
      }
    }
    const gateUp = (h.state.gates[b.side] ?? 0) > 0;
    const { r } = sideFrame(b.side, m.x, m.z);
    if (gateUp && !b.inside && r <= MAP.wallOut + SP.shamanStand) {
      // Stay back; poke anyone who walks up.
      for (const p of players) if (Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < 1.4) h.contact(b, p, t);
      m.state = t < (b.sp!.anim ?? 0) ? 'ATTACK' : 'IDLE';
      return;
    }
    h.walker(b, players, dt, t);
  }

  /** Cua Đào Hầm: walk to the moat, dig under the wall, come up inside the yard. */
  private mole(b: MonsterBrain, dt: number, t: number): boolean {
    const h = this.host;
    const m = b.m;
    const phase = b.sp!.phase ?? 0;
    if (phase >= 2 || b.inside) return false; // up inside: a normal walker now
    if (phase === 0) {
      const dig = sidePoint(b.side, MOAT.rOut + 1.2, b.lane);
      if (Math.hypot(dig.x - m.x, dig.z - m.z) > 0.4) {
        m.state = 'WALK';
        h.moveToward(m, dig.x, dig.z, h.speed(b) * h.slowAt(b), dt);
        return true;
      }
      b.sp!.phase = 1;
      b.sp!.until = t + SP.burrowSeconds;
      m.state = 'BURROW';
      h.ctx.flash?.('BURROW', '', m.x, m.z);
      return true;
    }
    // Underground: travel to a spot inside the walls.
    const up = sidePoint(b.side, MAP.wallIn - 3, b.lane * 0.6);
    const left = Math.max(0.05, (b.sp!.until ?? t) - t);
    const d = Math.hypot(up.x - m.x, up.z - m.z);
    h.moveToward(m, up.x, up.z, d / left, dt);
    m.state = 'BURROW';
    if (t >= (b.sp!.until ?? t)) {
      b.sp!.phase = 2;
      b.inside = true;
      m.x = up.x;
      m.z = up.z;
      m.state = 'WALK';
      h.ctx.flash?.('EMERGE', '', m.x, m.z);
    }
    return true;
  }

  /** Which gate side a point belongs to (for gate hits). */
  private sideOf(x: number, z: number, fallback: number): number {
    if (Math.max(Math.abs(x), Math.abs(z)) < MAP.wallIn - 1) return fallback;
    return Math.abs(z) >= Math.abs(x) ? (z < 0 ? 0 : 2) : x > 0 ? 1 : 3;
  }
}
