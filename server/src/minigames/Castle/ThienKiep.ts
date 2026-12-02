import { LORDS, PACE, elementCode, hasAvatar, parseKit, ELEMENT_IDS } from '@sp/shared';
import type { GamePlayer } from '../framework/types.ts';
import type { MonsterBrain } from './Logic.ts';
import type { SpecialHost } from './Specials.ts';

/** Thiên Kiếp Sứ tuning. */
export const KIEP = {
  /** Circles its prey this far out, this high (comes down low now and then so swords reach it). */
  orbit: 7, height: 7, lowHeight: 1.6,
  /** Three orbs every `volleyEvery` s; a giant orb every `giantEvery` s; down low `downFor` s every `downEvery` s. */
  volleyEvery: 2.4 * PACE, volleyOrbs: 3, orbDamage: 12, orbRadius: 1.6,
  giantEvery: 7 * PACE, giantRadius: 3.5, giantDamage: 8, giantTicks: 4,
  downEvery: 9, downFor: 3,
} as const;

/**
 * Thiên Kiếp: when someone holds Pháp Tướng, heaven sends its envoys — small flying Thiên Đế with
 * Vạn Tượng Thần Thủ's ring of element orbs. They hunt the Pháp Tướng holder, throw volleys of slow
 * orbs (step aside) and giant orbs that leave a burning field, and every few seconds swoop down low
 * where swords can reach them.
 */
export class ThienKiep {
  private readonly h: SpecialHost & { schedule(at: number, run: (t: number) => void): void };

  constructor(host: SpecialHost & { schedule(at: number, run: (t: number) => void): void }) {
    this.h = host;
  }

  /** Its brain this tick (instead of walking to a gate). */
  update(b: MonsterBrain, players: readonly GamePlayer[], dt: number, t: number): void {
    const m = b.m;
    const sp = (b.sp ??= {});
    if (sp.volley === undefined) {
      sp.volley = t + 1.5 + this.h.ctx.rng();
      sp.giant = t + KIEP.giantEvery * (0.6 + this.h.ctx.rng() * 0.4);
      sp.down = t + KIEP.downEvery;
      sp.angle = this.h.ctx.rng() * Math.PI * 2;
      sp.elem = Math.floor(this.h.ctx.rng() * ELEMENT_IDS.length);
    }
    const prey = this.prey(players, m.x, m.z);
    if (!prey) {
      m.state = 'WALK';
      return;
    }
    const ps = prey.sim.state;
    // Down low for a moment now and then (the sword window), then back up.
    const low = t >= sp.down! && t < sp.down! + KIEP.downFor;
    if (t >= sp.down! + KIEP.downFor) sp.down = t + KIEP.downEvery;
    sp.angle! += dt * (low ? 0.2 : 0.55);
    const r = low ? 3.5 : KIEP.orbit;
    const gx = ps.x + Math.cos(sp.angle!) * r;
    const gz = ps.z + Math.sin(sp.angle!) * r;
    this.h.moveToward(m, gx, gz, this.h.speed(b), dt);
    const wantY = (low ? KIEP.lowHeight : KIEP.height) + Math.max(0, ps.y) + Math.sin(t * 2 + m.id) * 0.3;
    m.y += (wantY - m.y) * Math.min(1, dt * 2);
    m.yaw = Math.atan2(ps.x - m.x, ps.z - m.z);
    m.state = low ? 'ATTACK' : 'WALK';
    if (low) return; // no throwing while down low
    if (t >= sp.volley!) {
      sp.volley = t + KIEP.volleyEvery * (m.enraged ? 0.7 : 1);
      sp.elem = (sp.elem! + 1) % ELEMENT_IDS.length;
      for (let k = 0; k < KIEP.volleyOrbs; k++) {
        const off = (k - (KIEP.volleyOrbs - 1) / 2) * 1.6;
        this.orb(m.x, m.y + 1.5, m.z, ps.x + off * Math.cos(m.yaw), Math.max(0, ps.y), ps.z - off * Math.sin(m.yaw), KIEP.orbRadius, KIEP.orbDamage, 0, sp.elem!, t + k * 0.15);
      }
    }
    if (t >= sp.giant!) {
      sp.giant = t + KIEP.giantEvery;
      this.orb(m.x, m.y + 1.5, m.z, ps.x, Math.max(0, ps.y), ps.z, KIEP.giantRadius, KIEP.giantDamage, KIEP.giantTicks, (sp.elem! + 3) % ELEMENT_IDS.length, t);
    }
  }

  /** The Pháp Tướng holder first, else whoever is nearest. */
  private prey(players: readonly GamePlayer[], x: number, z: number): GamePlayer | null {
    let best: GamePlayer | null = null;
    let score = Infinity;
    for (const p of players) {
      if (p.state.downed || p.state.roundState !== 'ACTIVE') continue;
      const s = p.sim.state;
      const d = Math.hypot(s.x - x, s.z - z);
      const avatar = p.state.weapon !== 'FIST' && hasAvatar(p.state.weaponTier, parseKit(p.state.kit).armor, parseKit(p.state.kit).lost);
      const sc = d - (avatar ? 60 : 0);
      if (sc < score) {
        score = sc;
        best = p;
      }
    }
    return best;
  }

  /**
   * A slow orb (you can step out of its ring) from the envoy to (tx, ty, tz); it bursts there.
   * `ticks` > 0: a giant orb leaving a field that hurts every 0.5 s.
   */
  private orb(x: number, y: number, z: number, tx: number, ty: number, tz: number, radius: number, damage: number, ticks: number, elem: number, at: number): void {
    const flight = Math.hypot(tx - x, ty - y, tz - z) / LORDS.lordBoltSpeed;
    this.h.schedule(at, () => this.h.ctx.flash?.('DARK_BOLT', '', x, z, tx, tz, y, ty + 0.9));
    const code = elementCode(ELEMENT_IDS[elem] ?? 'FIRE');
    const hit = (tt: number, dmg: number) => {
      for (const p of this.h.ctx.players) {
        if (p.state.roundState !== 'ACTIVE' || p.state.downed) continue;
        const s = p.sim.state;
        if (Math.hypot(s.x - tx, s.z - tz) > radius + 0.4 || Math.abs(s.y - ty) > 2.5) continue;
        this.h.hurt(p, dmg, tx, tz, tt, ticks > 0 ? 0 : 6, ticks > 0 ? 0 : 0.3);
      }
    };
    this.h.schedule(at + flight, (tt) => {
      this.h.ctx.flash?.('E_BURST', '', tx, tz, tx, tz, code, radius);
      hit(tt, damage);
      for (let k = 1; k <= ticks; k++) {
        this.h.schedule(tt + k * 0.5, (t2) => {
          this.h.ctx.flash?.('E_BURST', '', tx, tz, tx, tz, code, radius * 0.9);
          hit(t2, damage * 0.5);
        });
      }
    });
  }
}
