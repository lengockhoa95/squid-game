import { LORDS, MAP, SPECIALS as SP, isBoss, sidePoint, type MonsterKind } from '@sp/shared';
import type { GamePlayer } from '../framework/types.ts';
import type { MonsterBrain } from './Logic.ts';
import type { SpecialHost } from './Specials.ts';

/** What the newer mid bosses need beyond the special monsters' host. */
export interface LordHost extends SpecialHost {
  schedule(at: number, run: (t: number) => void): void;
}

/**
 * The newer mid bosses: Nhện Chúa (webs people down off the walls, a stream of spiderlings),
 * Lang Vương (pounces, howls up a pack, brings the night, splits into shadows) and Hắc Ám Pháp Vương
 * (keeps its distance, blinks, wards and raises the dead, dark bolts you can dodge, calls copies).
 */
export class CastleLords {
  private readonly h: LordHost;
  /** Recent deaths (Hắc Ám Pháp Vương raises them). */
  private readonly dead: Array<{ kind: MonsterKind; x: number; z: number; side: number; at: number }> = [];

  constructor(host: LordHost) {
    this.h = host;
  }

  reset(): void {
    this.dead.length = 0;
  }

  update(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    b.sp ??= {};
    if (b.m.kind === 'SPIDER_QUEEN') this.queen(b, players, dt, t);
    else if (b.m.kind === 'WOLF_KING') this.wolfKing(b, players, dt, t);
    else this.darkLord(b, players, dt, t);
  }

  onDeath(b: MonsterBrain, t: number): void {
    if (b.m.kind === 'WOLF_KING') this.h.state.night = 0; // the night lifts with him
    if (isBoss(b.m.kind) || b.m.kind === 'SPIDERLING') return;
    this.dead.push({ kind: b.m.kind as MonsterKind, x: b.m.x, z: b.m.z, side: b.side, at: t });
    if (this.dead.length > 40) this.dead.shift();
  }

  // --- Nhện Chúa ------------------------------------------------------------------------------

  private queen(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.h;
    const m = b.m;
    const phase = m.phase || 1;
    b.sp!.web ??= t + 2;
    b.sp!.brood ??= t + 4;
    if (t < (b.sp!.busy ?? 0)) {
      m.state = 'ATTACK';
      return;
    }
    // Mạng Nhện Chúa: everyone in range is reeled in to her feet and held there.
    b.sp!.mass ??= t + LORDS.queenMassFirst;
    if (t >= b.sp!.mass) {
      b.sp!.mass = t + LORDS.queenMassEvery * (phase >= 3 ? 0.75 : 1);
      const caught = players.filter((p) => {
        const s = p.sim.state;
        return !p.state.downed && Math.hypot(s.x - m.x, s.z - m.z) <= LORDS.queenMassRange && !h.immune(p) && !h.webProof(p);
      });
      if (caught.length > 0) {
        b.sp!.busy = t + 1;
        h.ctx.flash?.('POP', '', m.x, m.z, m.x, m.z, 0, 4);
        h.banner('🕸 NHỆN CHÚA GIĂNG TƠ — cả đội bị kéo về!', t, 2.5);
        caught.forEach((p, i) => {
          const s = p.sim.state;
          const a = Math.atan2(s.x - m.x, s.z - m.z) + (i - (caught.length - 1) / 2) * 0.35;
          const ring = h.radius(b) + 1.6;
          h.ctx.flash?.('WEB', '', m.x, m.z, s.x, s.z, h.centerY(b) + 1, s.y + 1);
          p.state.hookX = m.x + Math.sin(a) * ring;
          p.state.hookY = 0.1;
          p.state.hookZ = m.z + Math.cos(a) * ring;
          p.state.hookUntil = t + LORDS.queenMassRoot;
          p.state.stunUntil = Math.max(p.state.stunUntil || 0, t + LORDS.queenMassRoot);
          h.ctx.spawnEffect?.('COCOON', p.id, s.x, s.z, LORDS.queenMassRoot);
        });
        return;
      }
    }
    // Web: people up on the walls and towers first — reeled down to her and stuck.
    if (t >= b.sp!.web) {
      let target: GamePlayer | null = null;
      let best = -Infinity;
      for (const p of players) {
        const s = p.sim.state;
        const d = Math.hypot(s.x - m.x, s.z - m.z);
        if (p.state.downed || d > LORDS.queenWebRange || t < (p.state.stunUntil || 0) || h.immune(p) || h.webProof(p)) continue;
        if (!h.los(m.x, h.centerY(b) + 1, m.z, s.x, s.y + 1, s.z)) continue;
        const score = s.y * 3 - d;
        if (score > best) {
          best = score;
          target = p;
        }
      }
      b.sp!.web = t + (target ? LORDS.queenWebEvery * (phase >= 3 ? 0.5 : 1) : 1);
      if (target) {
        const s = target.sim.state;
        b.sp!.busy = t + 0.7;
        m.yaw = Math.atan2(s.x - m.x, s.z - m.z);
        h.ctx.flash?.('WEB', '', m.x, m.z, s.x, s.z, h.centerY(b) + 1, s.y + 1);
        const fx = Math.sin(m.yaw);
        const fz = Math.cos(m.yaw);
        target.state.hookX = m.x + fx * (h.radius(b) + 1.4);
        target.state.hookY = 0.1;
        target.state.hookZ = m.z + fz * (h.radius(b) + 1.4);
        target.state.hookUntil = t + SP.webPull + 0.2;
        target.state.stunUntil = Math.max(target.state.stunUntil || 0, t + SP.webPull + SP.webRoot);
        h.ctx.spawnEffect?.('COCOON', target.id, s.x, s.z, SP.webPull + SP.webRoot);
        return;
      }
    }
    // A brood of spiderlings.
    if (t >= b.sp!.brood) {
      b.sp!.brood = t + LORDS.queenBroodEvery;
      const n = phase >= 3 ? LORDS.queenBroodLate : LORDS.queenBrood;
      h.ctx.flash?.('POP', '', m.x, m.z, m.x, m.z, 0, 2.5);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        h.spawn('SPIDERLING', t, 1 + h.state.wave * 0.1, b.side, { x: m.x + Math.cos(a) * 2.2, z: m.z + Math.sin(a) * 2.2 });
      }
    }
    h.walker(b, players, dt, t);
  }

  // --- Lang Vương -----------------------------------------------------------------------------

  private wolfKing(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.h;
    const m = b.m;
    const phase = m.phase || 1;
    b.sp!.pounce ??= t + 3;
    b.sp!.howl ??= t + 5;
    // Phase 2: the night falls while he lives.
    if (phase >= 2 && !h.state.night) h.state.night = LORDS.wolfNight;
    // Phase 3, once: two shadow wolves split off.
    if (phase >= 3 && !b.sp!.split) {
      b.sp!.split = 1;
      h.ctx.flash?.('HOWL', '', m.x, m.z, m.x, m.z, 0, 6);
      for (const s of [-1, 1]) h.spawn('WOLF_ALPHA', t, 1.5 + h.state.wave * 0.1, b.side, { x: m.x + s * 2.5, z: m.z });
    }
    // Mid-pounce: fly to the spot, land hard.
    if (b.sp!.landAt) {
      const f = Math.min(1, 1 - (b.sp!.landAt - t) / 0.45);
      m.x = b.sp!.fromX! + (b.sp!.toX! - b.sp!.fromX!) * f;
      m.z = b.sp!.fromZ! + (b.sp!.toZ! - b.sp!.fromZ!) * f;
      m.state = 'ATTACK';
      if (f < 1) return;
      b.sp!.landAt = 0;
      h.ctx.flash?.('BULL_STOMP', '', m.x, m.z, m.x, m.z, 0, LORDS.wolfPounceRadius);
      for (const p of players) {
        if (p.state.downed || p.sim.state.y > 1.5) continue;
        if (Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) > LORDS.wolfPounceRadius) continue;
        h.hurt(p, LORDS.wolfPounceDamage, m.x, m.z, t, 9, 0.5);
      }
      return;
    }
    if (t >= b.sp!.pounce) {
      const prey = players
        .filter((p) => !p.state.downed && p.sim.state.y < 1.5 && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < LORDS.wolfPounceRange)
        .sort((a, c) => Math.hypot(a.sim.state.x - m.x, a.sim.state.z - m.z) - Math.hypot(c.sim.state.x - m.x, c.sim.state.z - m.z))[0];
      b.sp!.pounce = t + (prey ? LORDS.wolfPounceEvery * (phase >= 2 ? 0.7 : 1) : 1);
      if (prey && h.los(m.x, 1, m.z, prey.sim.state.x, 1, prey.sim.state.z)) {
        const s = prey.sim.state;
        m.yaw = Math.atan2(s.x - m.x, s.z - m.z);
        b.sp!.fromX = m.x;
        b.sp!.fromZ = m.z;
        // Lands just short of where they stand.
        const d = Math.hypot(s.x - m.x, s.z - m.z) || 1;
        b.sp!.toX = s.x - ((s.x - m.x) / d) * 0.8;
        b.sp!.toZ = s.z - ((s.z - m.z) / d) * 0.8;
        b.sp!.landAt = t + 0.45;
        h.ctx.flash?.('CHARGE', '', m.x, m.z, b.sp!.toX, b.sp!.toZ, 0, 3);
        return;
      }
    }
    // Howl: a pack answers.
    if (t >= b.sp!.howl) {
      b.sp!.howl = t + LORDS.wolfHowlEvery;
      h.ctx.flash?.('HOWL', '', m.x, m.z, m.x, m.z, 0, 10);
      for (let k = 0; k < LORDS.wolfPack; k++) {
        const a = (k / LORDS.wolfPack) * Math.PI * 2;
        h.spawn('WOLF', t, 1 + h.state.wave * 0.1, b.side, { x: m.x + Math.cos(a) * 3, z: m.z + Math.sin(a) * 3 });
      }
    }
    h.walker(b, players, dt, t);
  }

  // --- Hắc Ám Pháp Vương -----------------------------------------------------------------------

  private darkLord(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const h = this.h;
    const m = b.m;
    const phase = m.phase || 1;
    b.sp!.blink ??= t + 5;
    b.sp!.ward ??= t + 2;
    b.sp!.raise ??= t + 6;
    b.sp!.bolt ??= t + 2;
    // Phase 3, once: copies of the heroes join the fight.
    if (phase >= 3 && !b.sp!.mimics) {
      b.sp!.mimics = 1;
      h.ctx.flash?.('HEAL_PULSE', '', m.x, m.z, m.x, m.z, m.y, 6);
      for (let k = 0; k < LORDS.lordMimics; k++) {
        const a = (k / LORDS.lordMimics) * Math.PI * 2;
        h.spawn('MIMIC', t, 1 + h.state.wave * 0.1, b.side, { x: m.x + Math.cos(a) * 2.5, z: m.z + Math.sin(a) * 2.5 });
      }
    }
    // Blink: somewhere else around the castle, out of reach.
    if (t >= b.sp!.blink) {
      b.sp!.blink = t + LORDS.lordBlinkEvery * (phase >= 2 ? 0.75 : 1);
      const side = Math.floor(h.ctx.rng() * 4);
      const to = sidePoint(side, MAP.wallOut + LORDS.lordStand, (h.ctx.rng() - 0.5) * 16);
      h.ctx.flash?.('BLINK', '', m.x, m.z, to.x, to.z);
      m.x = to.x;
      m.z = to.z;
      b.side = side;
      b.inside = false;
    }
    // Ward the monsters around him.
    if (t >= b.sp!.ward) {
      b.sp!.ward = t + LORDS.lordWardEvery;
      const near = h.alive().filter((o) => o !== b && !isBoss(o.m.kind) && Math.hypot(o.m.x - m.x, o.m.z - m.z) < LORDS.lordWardRange);
      if (near.length > 0) {
        h.ctx.flash?.('HEAL_PULSE', '', m.x, m.z, m.x, m.z, m.y, LORDS.lordWardRange);
        for (const o of near) o.ward = Math.max(o.ward ?? 0, o.m.maxHp * LORDS.lordWardFrac);
      }
    }
    // Raise the recently fallen.
    if (t >= b.sp!.raise) {
      b.sp!.raise = t + LORDS.lordRaiseEvery;
      const fresh = this.dead.filter((d) => t - d.at < 15).slice(-LORDS.lordRaise);
      for (const d of fresh) {
        this.dead.splice(this.dead.indexOf(d), 1);
        h.ctx.flash?.('UNDYING', '', d.x, d.z);
        h.spawn(d.kind, t, 0.7 + h.state.wave * 0.1, d.side, { x: d.x, z: d.z });
      }
    }
    // Dark bolts: slow enough to step out of.
    if (t >= b.sp!.bolt) {
      const prey = players
        .filter((p) => !p.state.downed && Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < LORDS.lordBoltRange && h.los(m.x, m.y + 3, m.z, p.sim.state.x, p.sim.state.y + 1, p.sim.state.z))
        .sort((a, c) => Math.hypot(a.sim.state.x - m.x, a.sim.state.z - m.z) - Math.hypot(c.sim.state.x - m.x, c.sim.state.z - m.z))[0];
      b.sp!.bolt = t + (prey ? LORDS.lordBoltEvery * (phase >= 2 ? 0.7 : 1) : 0.8);
      if (prey) {
        const s = prey.sim.state;
        const tx = s.x;
        const ty = s.y;
        const tz = s.z;
        const d = Math.hypot(tx - m.x, tz - m.z);
        m.yaw = Math.atan2(tx - m.x, tz - m.z);
        b.sp!.anim = t + 0.6;
        h.ctx.flash?.('DARK_BOLT', '', m.x, m.z, tx, tz, m.y + 3, ty + 1);
        h.schedule(t + d / LORDS.lordBoltSpeed, (tt) => {
          h.ctx.flash?.('POP', '', tx, tz, tx, tz, ty, LORDS.lordBoltRadius);
          for (const p of players) {
            const ps = p.sim.state;
            if (p.state.downed || Math.hypot(ps.x - tx, ps.z - tz) > LORDS.lordBoltRadius || Math.abs(ps.y - ty) > 2) continue;
            h.hurt(p, LORDS.lordBoltDamage, tx, tz, tt, 3, 0.2);
          }
        });
      }
    }
    // Keep his distance unless he got inside.
    const home = sidePoint(b.side, MAP.wallOut + LORDS.lordStand, b.lane);
    if (!b.inside && Math.hypot(home.x - m.x, home.z - m.z) > 1) {
      m.state = 'WALK';
      h.moveToward(m, home.x, home.z, h.speed(b) * h.slowAt(b), dt);
      return;
    }
    for (const p of players) if (Math.hypot(p.sim.state.x - m.x, p.sim.state.z - m.z) < h.radius(b) + 1.2) h.contact(b, p, t);
    m.state = t < (b.sp!.anim ?? 0) ? 'ATTACK' : 'IDLE';
  }
}
