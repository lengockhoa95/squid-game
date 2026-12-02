import {
  hasAcc, kitAccs,
  BOSS_LOOT, HON_BINH, HON_BINH_FX, HON_BINH_KINDS, RELIC, ULT_TIER, honBinhSoul, WEAPONS, formatDraft, formatKit, isAccessoryId, isBoss, isGuardId, isWeaponId, parseDraft, parseKit,
  type LootDraft, type MonsterKind, type WeaponId,
} from '@sp/shared';
import type { CastleState, ElementEffect } from '@sp/shared/schema';
import type { GamePlayer, MinigameContext } from '../framework/types.ts';
import type { MonsterBrain } from './Logic.ts';

/** What the boss items need from the castle. */
export interface RelicHost {
  ctx: MinigameContext;
  state: CastleState;
  alive(): MonsterBrain[];
  radius(b: MonsterBrain): number;
  centerY(b: MonsterBrain): number;
  damage(b: MonsterBrain, amount: number, by: GamePlayer, t: number, opts?: { magic?: boolean; crit?: boolean }): void;
  schedule(at: number, run: (t: number) => void): void;
  /** Put a boss weapon in the bag (the one in hand stays unless the hands are empty). */
  giveWeapon(p: GamePlayer, weapon: WeaponId, tier: number): void;
  /** A sword-energy line from `p` along `yaw` (len m, width m); returns how far it went. */
  energyLine(p: GamePlayer, yaw: number, len: number, width: number, dmg: number, knock: number, t: number): number;
  /** Fly `p` to (x, y, z) over `seconds` (the hook pull). */
  dash(p: GamePlayer, x: number, y: number, z: number, seconds: number, t: number): void;
  weaponDamage(p: GamePlayer): number;
  banner(text: string, t: number, seconds: number): void;
}

/** A fighter on a player's side: a spirit wolf, a spiderling, a raised skeleton or the soul of a boss weapon (Hồn Binh). */
interface Ally {
  owner: GamePlayer;
  kind: 'WOLF' | 'SPIDERLING' | 'SKELETON' | 'SOUL';
  /** SOUL: which boss it is (HON_BINH_KINDS index). */
  idx?: number;
  x: number;
  z: number;
  until: number;
  next: number;
  angle: number;
  e: ElementEffect | null;
}

const ALLY_FX: Record<Ally['kind'], string> = { WOLF: 'ALLY_WOLF', SPIDERLING: 'ALLY_SPIDER', SKELETON: 'ALLY_SKELETON', SOUL: 'ALLY_SOUL' };
const ALLY_SPEED: Record<Ally['kind'], number> = { WOLF: 10, SPIDERLING: 8, SKELETON: 6, SOUL: 9 };

/**
 * Đồ boss: who did the most against the boss (cống hiến), the loot draft after it falls, and what
 * the boss weapons, shields and phụ kiện do.
 */
export class CastleRelics {
  private readonly h: RelicHost;
  /** Cống hiến this boss fight; the bosses' total health seen (for revive credit). */
  private readonly contrib = new Map<string, number>();
  private bossHp = 0;
  private fighting = false;
  private draftEnds = 0;
  private botPickAt = 0;
  private readonly allies: Ally[] = [];
  /** Per player: swing / shot counters, last time each item fired, run start (Vòng Sừng). */
  private readonly counts = new Map<string, number>();
  private readonly ready = new Map<string, number>();
  /** Hồn Binh: how full each player's soul is (seconds of attacking). */
  private readonly soulCharge = new Map<string, number>();
  /** Thiên Kiếp Lôi Kiếm: the storm cloud over each wielder. */
  private readonly clouds = new Map<string, ElementEffect>();
  /** Hồn Binh: until when the soul is busy with its move, and where it faces then. */
  private readonly soulBusy = new Map<string, { until: number; x: number; z: number }>();
  private readonly runFrom = new Map<string, number>();
  /** Nanh Tru: players hasted until. */
  private readonly hasteUntil = new Map<string, number>();
  /** Áo Choàng Tơ: monsters already bound back (no chain). */
  private readonly silkAt = new WeakMap<MonsterBrain, number>();

  constructor(host: RelicHost) {
    this.h = host;
  }

  reset(): void {
    for (const a of this.allies) if (a.e) a.e.until = 0;
    this.allies.length = 0;
    for (const e of this.clouds.values()) e.until = 0;
    this.clouds.clear();
    this.contrib.clear();
    this.fighting = false;
    this.h.state.loot = '';
    this.h.state.lootShare = '';
  }

  // --- Cống hiến & the draft ------------------------------------------------------------------

  /** A boss wave starts: cống hiến counts from now. */
  bossFightStart(): void {
    this.contrib.clear();
    this.bossHp = 0;
    this.fighting = true;
  }

  onDamage(b: MonsterBrain, by: GamePlayer, dealt: number): void {
    if (!this.fighting || !isBoss(b.m.kind) || dealt <= 0) return;
    this.bossHp = Math.max(this.bossHp, b.m.maxHp);
    this.contrib.set(by.id, (this.contrib.get(by.id) ?? 0) + dealt);
  }

  onRevive(helper: GamePlayer): void {
    if (!this.fighting) return;
    this.contrib.set(helper.id, (this.contrib.get(helper.id) ?? 0) + this.bossHp * RELIC.reviveShare);
  }

  /**
   * The boss wave is cleared: draft `boss`'s loot in order of cống hiến. Returns when the draft
   * will be over at the latest (the break is kept at least that long).
   */
  bossDefeated(boss: MonsterKind, t: number): number {
    this.fighting = false;
    const items = [...(BOSS_LOOT[boss] ?? [])];
    const players = this.h.ctx.players.filter((p) => p.state.roundState === 'ACTIVE');
    if (items.length === 0 || players.length === 0) return t;
    const total = players.reduce((n, p) => n + (this.contrib.get(p.id) ?? 0), 0) || 1;
    const order = [...players].sort((a, b) => (this.contrib.get(b.id) ?? 0) - (this.contrib.get(a.id) ?? 0));
    this.h.state.lootShare = order.map((p) => `${p.id}:${Math.round(((this.contrib.get(p.id) ?? 0) / total) * 100)}`).join(',');
    const draft: LootDraft = { items, order: order.map((p) => p.id), turn: 0, until: t + RELIC.pickSeconds };
    this.h.state.loot = formatDraft(draft);
    this.botPickAt = t + 0.8;
    this.draftEnds = t + 1; // the break itself waits while the draft is open
    this.h.banner('🎁 CHIA ĐỒ BOSS — người góp công nhiều nhất chọn trước!', t, 3);
    return this.draftEnds;
  }

  /** `p` picks item `index` of the draft (only on their turn). */
  pick(p: GamePlayer, index: number, t: number): void {
    const d = parseDraft(this.h.state.loot);
    if (!d || d.order[d.turn] !== p.id || !d.items[index]) return;
    this.take(d, index, t);
  }

  private take(d: LootDraft, index: number, t: number): void {
    const p = this.h.ctx.players.find((o) => o.id === d.order[d.turn]);
    const [item] = d.items.splice(index, 1);
    if (p && item) this.apply(p, item, t);
    d.turn++;
    d.until = t + RELIC.pickSeconds;
    this.botPickAt = t + 0.8;
    if (d.items.length === 0 || d.turn >= d.order.length) {
      this.finishDraft(d);
      return;
    }
    this.h.state.loot = formatDraft(d);
  }

  /** Those left without an item get gold by their share of the cống hiến. */
  private finishDraft(d: LootDraft): void {
    const shares = new Map(this.h.state.lootShare.split(',').map((s) => s.split(':')).map(([id, pct]) => [id ?? '', Number(pct) || 0]));
    for (let i = d.turn; i < d.order.length; i++) {
      const p = this.h.ctx.players.find((o) => o.id === d.order[i]);
      if (p) p.state.gold = Math.min(65535, p.state.gold + Math.max(5, Math.round((RELIC.leftoverGold * (shares.get(p.id) ?? 0)) / 100)));
    }
    this.h.state.loot = '';
  }

  /** Hand `item` to `p`: a weapon into the bag, a shield or a phụ kiện onto them. */
  private apply(p: GamePlayer, item: string, t: number): void {
    const [kind, id] = item.split(':');
    const st = p.state;
    if (kind === 'W' && isWeaponId(id)) {
      this.h.giveWeapon(p, id, RELIC.weaponTier);
    } else if (kind === 'G' && isGuardId(id)) {
      const kit = parseKit(st.kit);
      kit.guard = id;
      st.kit = formatKit(kit);
    } else if (kind === 'A' && isAccessoryId(id)) {
      // As many phụ kiện as you collect, all worn; one you have already is paid in gold.
      const kit = parseKit(st.kit);
      const accs = kitAccs(kit);
      if (accs.includes(id)) st.gold = Math.min(65535, st.gold + 30);
      else {
        kit.acc = [...accs, id].join('+');
        st.kit = formatKit(kit);
      }
    }
    const s = p.sim.state;
    this.h.ctx.flash?.('LOOT', p.id, s.x, s.z, s.x, s.z, s.y, 0);
    void t;
  }

  // --- Weapons -------------------------------------------------------------------------------

  /** A boss bow / staff shot landed on `first` (or at `end`). */
  onShot(p: GamePlayer, weapon: WeaponId, first: MonsterBrain | null, end: { x: number; y: number; z: number }, dmg: number, t: number): void {
    const special = WEAPONS[weapon].special;
    const at = first ? { x: first.m.x, z: first.m.z } : end;
    if (first) this.honBinh(p, weapon, at, dmg, t);
    if (special === 'DRAGONBOW') {
      // Cung Hỏa Long: the arrow bursts into fire.
      this.h.ctx.flash?.('EXPLODE', p.id, at.x, at.z);
      for (const b of this.near(at.x, at.z, RELIC.dragonBlast)) {
        this.h.damage(b, dmg * RELIC.dragonBlastMul, p, t, { magic: true });
        this.burn(b, p, dmg * 0.6, RELIC.dragonBurn, t);
      }
    } else if (special === 'WEBBOW') {
      // Cung Tơ Nhện: the arrow binds; every 5th throws a net over the spot.
      if (first) this.root(first, RELIC.webRoot, t);
      if (this.count(p.id, 'web') % RELIC.webEvery === 0) {
        this.h.ctx.flash?.('WEB_NET', p.id, at.x, at.z, at.x, at.z, 0, RELIC.webNet);
        for (const b of this.near(at.x, at.z, RELIC.webNet)) this.root(b, RELIC.webNetRoot, t);
      }
    } else if (special === 'DARKSTAFF' && first) {
      // Trượng Hắc Ám: marked — if it dies now, it gets up on your side.
      first.sp = { ...(first.sp ?? {}), darkBy: 1, darkAt: t };
    }
  }

  /** A boss melee weapon swung (`hits`: what it struck). */
  onMelee(p: GamePlayer, weapon: WeaponId, hits: readonly MonsterBrain[], yaw: number, dmg: number, t: number): void {
    const special = WEAPONS[weapon].special;
    const s = p.sim.state;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    if (hits.length > 0) this.honBinh(p, weapon, { x: s.x + fx * 3, z: s.z + fz * 3 }, dmg, t);
    if (special === 'TITANFIST') {
      // Găng Cự Nhân: a shock ring where the fist lands; every 4th punch throws a boulder.
      const cx = s.x + fx * 1.6;
      const cz = s.z + fz * 1.6;
      this.h.ctx.flash?.('BULL_STOMP', p.id, cx, cz, cx, cz, s.y, RELIC.titanRing);
      for (const b of this.near(cx, cz, RELIC.titanRing)) this.h.damage(b, dmg * RELIC.titanRingMul, p, t, { magic: true });
      if (this.count(p.id, 'titan') % RELIC.titanRockEvery === 0) {
        const tx = s.x + fx * RELIC.titanRockRange;
        const tz = s.z + fz * RELIC.titanRockRange;
        this.h.ctx.flash?.('ROCK_THROW', p.id, s.x, s.z, tx, tz, s.y + 2.2, 0);
        this.h.schedule(t + 1.3, (tt) => {
          this.h.ctx.flash?.('ROCK_HIT', p.id, tx, tz, tx, tz, 0, RELIC.titanRockRadius);
          for (const b of this.near(tx, tz, RELIC.titanRockRadius)) this.h.damage(b, dmg * RELIC.titanRockMul, p, tt, { magic: true });
        });
      }
    } else if (special === 'MACE') {
      // Chùy Gai: every hit stuns; every 3rd swing smashes the ground.
      for (const b of hits) this.root(b, RELIC.maceStun, t);
      if (this.count(p.id, 'mace') % RELIC.maceEvery === 0) {
        this.h.ctx.flash?.('QUAKE', p.id, s.x, s.z);
        for (const b of this.near(s.x, s.z, RELIC.maceSlam)) {
          this.h.damage(b, dmg * RELIC.maceSlamMul, p, t, { magic: true });
          this.push(b, s.x, s.z, 2);
          this.root(b, 0.8, t);
        }
      }
    } else if (special === 'DRAGONBLADE') {
      // Đại Kiếm Hỏa Long: a wave of fire with every cut; what it cuts burns.
      const reach = this.h.energyLine(p, yaw, RELIC.dragonWave, 1.4, dmg * RELIC.dragonWaveMul, 0.6, t);
      this.h.ctx.flash?.('ESLASH', p.id, s.x, s.z, s.x + fx * reach, s.z + fz * reach, 4, 1.8);
      for (const b of hits) this.burn(b, p, dmg * 0.5, RELIC.dragonBurn, t);
    } else if (special === 'KIEPSWORD') {
      // Thiên Kiếp Lôi Kiếm: the first monster hit sends lightning chaining on through the nearest ones,
      // and every few hits a thunderbolt falls from the storm cloud over you onto the spot.
      const first = hits[0];
      if (first) {
        const seen = new Set<MonsterBrain>(hits);
        let from = first;
        let mul: number = RELIC.kiepArcMul;
        for (let k = 0; k < RELIC.kiepChain; k++) {
          let next: MonsterBrain | null = null;
          let best: number = RELIC.kiepArc;
          for (const o of this.h.alive()) {
            if (seen.has(o)) continue;
            const d = Math.hypot(o.m.x - from.m.x, o.m.z - from.m.z);
            if (d < best) {
              best = d;
              next = o;
            }
          }
          if (!next) break;
          seen.add(next);
          this.h.ctx.flash?.('KIEP_ARC', p.id, from.m.x, from.m.z, next.m.x, next.m.z, this.h.centerY(from), this.h.centerY(next));
          this.h.damage(next, dmg * mul, p, t, { magic: true });
          this.root(next, 0.3, t);
          from = next;
          mul *= RELIC.kiepChainFall;
        }
        if (this.count(p.id, 'kiep') % RELIC.kiepStrikeEvery === 0) {
          const sx = first.m.x;
          const sz = first.m.z;
          const R = RELIC.kiepStrikeRadius;
          this.h.ctx.flash?.('KIEP_MARK', p.id, sx, sz, sx, sz, RELIC.kiepStrikeDelay, R);
          this.h.schedule(t + RELIC.kiepStrikeDelay, (tt) => {
            this.h.ctx.flash?.('KIEP_BOLT', p.id, sx, sz, sx, sz, 0, R);
            for (const b of this.near(sx, sz, R)) {
              this.h.damage(b, dmg * RELIC.kiepStrikeMul, p, tt, { magic: true });
              this.root(b, 0.8, tt);
            }
          });
        }
      }
    } else if (special === 'CLAW') {
      // Vuốt Lang Vương: every 3rd hit bleeds; at night the claws bite harder.
      if (this.h.state.night > 0) for (const b of hits) this.h.damage(b, dmg * (RELIC.clawNightMul - 1), p, t, { magic: true });
      if (hits.length > 0 && this.count(p.id, 'claw') % RELIC.clawBleedEvery === 0) {
        for (const b of hits) this.burn(b, p, dmg * RELIC.clawBleedDps, RELIC.clawBleedSeconds, t);
        this.h.ctx.flash?.('BLOOD_BURST', p.id, s.x + fx * 1.5, s.z + fz * 1.5);
      }
    }
  }

  /** `by` killed `b`: Trượng Hắc Ám raises it, Túi Trứng Nhện may hatch a spiderling. */
  onKill(by: GamePlayer, b: MonsterBrain, t: number): void {
    if (b.sp?.darkBy && t - (b.sp.darkAt ?? -9) < 0.5 && by.state.weapon === 'DARKSTAFF' && !isBoss(b.m.kind)) {
      if (this.allies.filter((a) => a.owner === by && a.kind === 'SKELETON').length < RELIC.darkRaiseMax) this.spawnAlly(by, 'SKELETON', b.m.x, b.m.z, RELIC.darkRaiseSeconds, t);
    }
    if (hasAcc(by.state.kit, 'EGGS') && this.h.ctx.rng() < RELIC.eggChance) {
      if (this.allies.filter((a) => a.owner === by && a.kind === 'SPIDERLING').length < RELIC.eggMax) this.spawnAlly(by, 'SPIDERLING', b.m.x, b.m.z, RELIC.eggSeconds, t);
    }
  }

  // --- Hồn Binh -------------------------------------------------------------------------------

  /**
   * A landed hit with a boss weapon charges the soul that stays beside you; when full, the boss's
   * ghost does its move once. It grows with your kills (bigger, stronger, wider).
   */
  private honBinh(p: GamePlayer, weapon: WeaponId, aim: { x: number; z: number }, dmg: number, t: number): void {
    const kind = HON_BINH[weapon];
    if (!kind || p.state.weaponTier < ULT_TIER) return;
    const F = HON_BINH_FX;
    const key = `${p.id}:hon`;
    const charge = Math.min(F.chargeNeed, (this.soulCharge.get(key) ?? 0) + WEAPONS[weapon].cooldown);
    this.soulCharge.set(key, charge);
    if (charge < F.chargeNeed - 1e-6 || t < (this.ready.get(key) ?? 0)) return;
    this.soulCharge.set(key, 0);
    this.ready.set(key, t + F.cooldown);
    this.soulBusy.set(p.id, { until: t + F.seconds, x: aim.x, z: aim.z });
    const soul = honBinhSoul(parseKit(p.state.kit).kills);
    dmg *= soul.power;
    const A = soul.area;
    const s = p.sim.state;
    const yaw = Math.atan2(aim.x - s.x, aim.z - s.z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // The ghost (drawn by the client beside you, facing the aim).
    this.h.ctx.flash?.('HON_BINH', p.id, s.x, s.z, s.x + fx * 4, s.z + fz * 4, s.y, HON_BINH_KINDS.indexOf(kind));
    const line = (len: number, width: number): MonsterBrain[] =>
      this.h.alive().filter((b) => {
        const dx = b.m.x - s.x;
        const dz = b.m.z - s.z;
        const along = dx * fx + dz * fz;
        return along > -0.5 && along < len + this.h.radius(b) && Math.abs(dx * fz - dz * fx) < width + this.h.radius(b);
      });
    switch (kind) {
      case 'COLOSSUS': {
        // Cự Nhân stamps: a big shock ring, everything thrown up.
        const cx = s.x + fx * 3;
        const cz = s.z + fz * 3;
        this.h.ctx.flash?.('BULL_STOMP', p.id, cx, cz, cx, cz, s.y, (F.stompRadius * A));
        for (const b of this.near(cx, cz, (F.stompRadius * A))) {
          this.h.damage(b, dmg * F.stompMul, p, t, { magic: true });
          this.push(b, cx, cz, 3);
          this.root(b, 0.8, t);
        }
        break;
      }
      case 'MINOTAUR': {
        // Minotaur charges down the line, scattering what it hits.
        this.h.ctx.flash?.('CHARGE', p.id, s.x, s.z, s.x + fx * (F.chargeLen * A), s.z + fz * (F.chargeLen * A), s.y, 3);
        for (const b of line((F.chargeLen * A), F.chargeWidth)) {
          this.h.damage(b, dmg * F.chargeMul, p, t, { magic: true });
          if (!isBoss(b.m.kind)) {
            const side = (b.m.x - s.x) * fz - (b.m.z - s.z) * fx >= 0 ? 1 : -1;
            b.m.x += fz * side * 3;
            b.m.z -= fx * side * 3;
            this.root(b, 0.6, t);
          }
        }
        break;
      }
      case 'DRAGON': {
        // Hỏa Long sweeps past breathing a lane of fire.
        this.h.ctx.flash?.('MOUNT_FIRE', p.id, s.x, s.z, s.x + fx, s.z + fz, s.y + 3, 3);
        for (const b of line((F.fireLen * A), F.fireWidth)) {
          this.h.damage(b, dmg * F.fireMul, p, t, { magic: true });
          this.burn(b, p, dmg, F.fireBurn, t);
        }
        break;
      }
      case 'SPIDER_QUEEN': {
        // Nhện Chúa throws a great web over the spot ahead.
        const cx = s.x + fx * F.webAt * A;
        const cz = s.z + fz * F.webAt * A;
        this.h.ctx.flash?.('WEB_NET', p.id, cx, cz, cx, cz, 0, (F.webRadius * A));
        for (const b of this.near(cx, cz, (F.webRadius * A))) {
          this.h.damage(b, dmg * F.webMul, p, t, { magic: true });
          this.root(b, F.webRoot, t);
        }
        break;
      }
      case 'WOLF_KING': {
        // Lang Vương pounces on the three nearest, one after another.
        const prey = this.h.alive()
          .filter((b) => Math.hypot(b.m.x - s.x, b.m.z - s.z) < (F.pounceRange * A))
          .sort((a, b) => Math.hypot(a.m.x - s.x, a.m.z - s.z) - Math.hypot(b.m.x - s.x, b.m.z - s.z))
          .slice(0, F.pounces);
        prey.forEach((b, k) => {
          this.h.schedule(t + k * 0.25, (tt) => {
            if (b.m.state === 'DIE') return;
            this.h.ctx.flash?.('CHARGE', p.id, s.x, s.z, b.m.x, b.m.z, s.y, 3);
            this.h.damage(b, dmg * F.pounceMul, p, tt, { magic: true });
            this.root(b, 0.5, tt);
          });
        });
        break;
      }
      case 'THIEN_KIEP': {
        // Thiên Kiếp Sứ: a volley of element orbs, one into each of the nearest monsters ahead.
        const prey = this.h.alive()
          .filter((b) => Math.hypot(b.m.x - s.x, b.m.z - s.z) < (F.kiepRange * A))
          .sort((a, b) => Math.hypot(a.m.x - aim.x, a.m.z - aim.z) - Math.hypot(b.m.x - aim.x, b.m.z - aim.z))
          .slice(0, F.kiepOrbs);
        prey.forEach((b, k) => {
          this.h.schedule(t + k * 0.12, (tt) => {
            if (b.m.state === 'DIE') return;
            this.h.ctx.flash?.('DARK_BOLT', p.id, s.x, s.z, b.m.x, b.m.z, s.y + 3, this.h.centerY(b));
            this.h.schedule(tt + 0.35, (t2) => {
              if (b.m.state === 'DIE') return;
              this.h.ctx.flash?.('E_BURST', p.id, b.m.x, b.m.z, b.m.x, b.m.z, 1 + (k % 9), 2.2);
              for (const o of this.near(b.m.x, b.m.z, 2.2)) this.h.damage(o, dmg * F.kiepMul, p, t2, { magic: true });
            });
          });
        });
        break;
      }
      case 'DARK_LORD': {
        // Hắc Ám Pháp Vương: a burst of darkness ahead, and skeletons rise on your side.
        this.h.ctx.flash?.('POP', p.id, aim.x, aim.z, aim.x, aim.z, 0, (F.burstRadius * A));
        for (const b of this.near(aim.x, aim.z, (F.burstRadius * A))) this.h.damage(b, dmg * F.burstMul, p, t, { magic: true });
        for (let k = 0; k < F.raise; k++) {
          const a = (k / F.raise) * Math.PI * 2;
          const x = s.x + fx * 2 + Math.cos(a) * 1.5;
          const z = s.z + fz * 2 + Math.sin(a) * 1.5;
          this.h.ctx.flash?.('UNDYING', p.id, x, z);
          this.spawnAlly(p, 'SKELETON', x, z, RELIC.darkRaiseSeconds, t);
        }
        break;
      }
    }
  }

  // --- Shields & phụ kiện --------------------------------------------------------------------

  /** `p` blocked a hit with their shield (Khiên Cự Nhân answers with a shock ring). */
  onBlock(p: GamePlayer, t: number): void {
    const guard = parseKit(p.state.kit).guard;
    if (guard === 'K') {
      this.kiepShield(p, t);
      return;
    }
    if (guard !== 'C' || t < (this.ready.get(`${p.id}:bash`) ?? 0)) return;
    this.ready.set(`${p.id}:bash`, t + RELIC.colossusBashEvery);
    const s = p.sim.state;
    this.h.ctx.flash?.('BULL_STOMP', p.id, s.x, s.z, s.x, s.z, s.y, RELIC.colossusBashRadius);
    for (const b of this.near(s.x, s.z, RELIC.colossusBashRadius)) this.push(b, s.x, s.z, RELIC.colossusBashKnock);
  }

  /** Kiếp Lôi Thuẫn: a block sends lightning jumping through the 3 nearest monsters. */
  private kiepShield(p: GamePlayer, t: number): void {
    if (t < (this.ready.get(`${p.id}:kiep`) ?? 0)) return;
    this.ready.set(`${p.id}:kiep`, t + RELIC.kiepShieldEvery);
    const s = p.sim.state;
    let from = { x: s.x, z: s.z, y: s.y + 1 };
    const seen = new Set<MonsterBrain>();
    const dmg = Math.max(6, this.h.weaponDamage(p) * RELIC.kiepShieldMul);
    for (let k = 0; k < 3; k++) {
      let next: MonsterBrain | null = null;
      let best: number = RELIC.kiepShieldRange;
      for (const b of this.h.alive()) {
        if (seen.has(b)) continue;
        const d = Math.hypot(b.m.x - from.x, b.m.z - from.z);
        if (d < best) {
          best = d;
          next = b;
        }
      }
      if (!next) break;
      seen.add(next);
      const ny = this.h.centerY(next);
      this.h.ctx.flash?.('ZAP', p.id, from.x, from.z, next.m.x, next.m.z, from.y, ny);
      this.h.damage(next, dmg, p, t, { magic: true });
      this.root(next, 0.4, t);
      from = { x: next.m.x, z: next.m.z, y: ny };
    }
  }

  /** Monster `b` hit `p` up close (Áo Choàng Tơ binds it back). */
  onHurtBy(b: MonsterBrain, p: GamePlayer, t: number): void {
    if (!hasAcc(p.state.kit, 'SILK') || t < (this.silkAt.get(b) ?? 0)) return;
    this.silkAt.set(b, t + 3);
    this.root(b, RELIC.silkRoot, t);
    this.h.ctx.flash?.('WEB_NET', p.id, b.m.x, b.m.z, b.m.x, b.m.z, 0, 1);
  }

  /** Áo Choàng Tơ: webs and cocoons do not stick. */
  webProof(p: GamePlayer): boolean {
    return hasAcc(p.state.kit, 'SILK');
  }

  /** Speed from items (Cánh Hỏa Long, Nanh Tru's howl). */
  speedMul(p: GamePlayer, t: number): number {
    return (hasAcc(p.state.kit, 'WINGS') ? 1 + RELIC.wingsSpeed : 1) * (t < (this.hasteUntil.get(p.id) ?? 0) ? RELIC.fangMul : 1);
  }

  /** Attack cooldown multiplier from items (Nanh Tru's howl). */
  cooldownMul(p: GamePlayer, t: number): number {
    return t < (this.hasteUntil.get(p.id) ?? 0) ? 1 / RELIC.fangMul : 1;
  }

  tick(dt: number, t: number): void {
    // The draft: bots pick at once; people pick when they like (the break waits; only AFK runs out).
    const d = parseDraft(this.h.state.loot);
    if (d) {
      const who = this.h.ctx.players.find((o) => o.id === d.order[d.turn]);
      if (!who || who.state.roundState !== 'ACTIVE' || (who.state.isBot && t >= this.botPickAt) || t >= d.until) this.take(d, 0, t);
    }
    for (const p of this.h.ctx.players) {
      if (p.state.roundState !== 'ACTIVE' || p.state.downed) continue;
      const kit = parseKit(p.state.kit);
      const s = p.sim.state;
      if (hasAcc(kit, 'HORN')) this.horn(p, t);
      else this.runFrom.delete(p.id);
      if (hasAcc(kit, 'FANG') && t >= (this.ready.get(`${p.id}:fang`) ?? 0)) {
        this.ready.set(`${p.id}:fang`, t + RELIC.fangEvery);
        this.h.ctx.flash?.('HOWL', p.id, s.x, s.z, s.x, s.z, s.y, RELIC.fangRange);
        for (const o of this.h.ctx.players) {
          if (o.state.roundState === 'ACTIVE' && Math.hypot(o.sim.state.x - s.x, o.sim.state.z - s.z) <= RELIC.fangRange) this.hasteUntil.set(o.id, t + RELIC.fangSeconds);
        }
      }
      if (hasAcc(kit, 'SPIRIT') && !this.allies.some((a) => a.owner === p && a.kind === 'WOLF')) this.spawnAlly(p, 'WOLF', s.x - 1, s.z - 1, 9999, t);
      // Thiên Kiếp Lôi Kiếm: a storm cloud hangs over your head.
      let cloud = this.clouds.get(p.id);
      if (p.state.weapon === 'KIEPSWORD') {
        if (!cloud) {
          cloud = this.h.ctx.spawnEffect?.('KIEP_CLOUD', p.id, s.x, s.z, 9999) ?? undefined;
          if (cloud) this.clouds.set(p.id, cloud);
        }
        if (cloud) {
          cloud.x = s.x;
          cloud.z = s.z;
          cloud.y = s.y + 3.2;
        }
      } else if (cloud) {
        cloud.until = Math.min(cloud.until, t);
        this.clouds.delete(p.id);
      }
      // Hồn Binh (Truyền thuyết): the boss's soul walks beside you and bites monsters on its own.
      const hk = HON_BINH[p.state.weapon as WeaponId];
      const want = hk && p.state.weaponTier >= ULT_TIER ? HON_BINH_KINDS.indexOf(hk) : -1;
      const mine = this.allies.find((a) => a.owner === p && a.kind === 'SOUL');
      if (mine && mine.idx !== want) mine.until = 0;
      if (want >= 0 && (!mine || mine.until === 0)) this.spawnAlly(p, 'SOUL', s.x - 2, s.z - 2, 9999, t, want);
      if (kit.guard === 'D' && t >= (this.ready.get(`${p.id}:dark`) ?? 0)) {
        this.ready.set(`${p.id}:dark`, t + RELIC.darkShieldEvery);
        if (p.state.shield < RELIC.darkShield) {
          p.state.shield = RELIC.darkShield;
          this.h.ctx.flash?.('SHIELD_UP', p.id, s.x, s.z);
        }
      }
    }
    // The spirit wolf leaves with its phụ kiện.
    for (const a of this.allies) if (a.kind === 'WOLF' && !hasAcc(a.owner.state.kit, 'SPIRIT')) a.until = 0;
    this.updateAllies(dt, t);
  }

  /** Vòng Sừng: after running straight for a moment, a charge that throws monsters aside. */
  private horn(p: GamePlayer, t: number): void {
    const s = p.sim.state;
    const running = s.grounded && Math.hypot(s.vx, s.vz) > 4;
    if (!running) {
      this.runFrom.delete(p.id);
      return;
    }
    const from = this.runFrom.get(p.id) ?? t;
    this.runFrom.set(p.id, from);
    if (t - from < RELIC.hornRun || t < (this.ready.get(`${p.id}:horn`) ?? 0)) return;
    this.ready.set(`${p.id}:horn`, t + RELIC.hornEvery);
    this.runFrom.delete(p.id);
    const sp = Math.hypot(s.vx, s.vz) || 1;
    const fx = s.vx / sp;
    const fz = s.vz / sp;
    const tx = s.x + fx * RELIC.hornDash;
    const tz = s.z + fz * RELIC.hornDash;
    this.h.dash(p, tx, s.y, tz, 0.3, t);
    this.h.ctx.flash?.('CHARGE', p.id, s.x, s.z, tx, tz, s.y, 2);
    const dmg = this.h.weaponDamage(p) * RELIC.hornMul;
    for (const b of this.h.alive()) {
      const dx = b.m.x - s.x;
      const dz = b.m.z - s.z;
      const along = dx * fx + dz * fz;
      if (along < -0.5 || along > RELIC.hornDash + this.h.radius(b) || Math.abs(dx * fz - dz * fx) > RELIC.hornWidth + this.h.radius(b)) continue;
      this.h.damage(b, dmg, p, t, { magic: true });
      if (!isBoss(b.m.kind)) {
        // Thrown to the side of the charge.
        const side = dx * fz - dz * fx >= 0 ? 1 : -1;
        b.m.x += fz * side * 2.5;
        b.m.z -= fx * side * 2.5;
        b.stunUntil = Math.max(b.stunUntil, t + 0.6);
      }
    }
  }

  // --- Allies ---------------------------------------------------------------------------------

  private spawnAlly(owner: GamePlayer, kind: Ally['kind'], x: number, z: number, seconds: number, t: number, idx?: number): void {
    const e = this.h.ctx.spawnEffect?.(ALLY_FX[kind], owner.id, x, z, Math.min(seconds, 9999)) ?? null;
    this.allies.push({ owner, kind, idx, x, z, until: t + seconds, next: t + 0.4, angle: this.h.ctx.rng() * Math.PI * 2, e });
  }

  private updateAllies(dt: number, t: number): void {
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i]!;
      const o = a.owner.sim.state;
      if (t >= a.until || a.owner.state.roundState !== 'ACTIVE') {
        if (a.e) a.e.until = Math.min(a.e.until, t);
        this.allies.splice(i, 1);
        continue;
      }
      // Bite the monster nearest to it within 12 m of its owner; otherwise trot around the owner.
      // (A boss soul is bigger the more its owner has killed: it keeps farther out and reaches farther.)
      const soul = a.kind === 'SOUL' ? honBinhSoul(parseKit(a.owner.state.kit).kills) : null;
      const maxY = a.kind === 'SOUL' && a.idx === 2 ? 12 : 4; // (the dragon's soul can bite flyers)
      let target: MonsterBrain | null = null;
      let best = 12;
      for (const b of this.h.alive()) {
        if (Math.hypot(b.m.x - o.x, b.m.z - o.z) > 12 || this.h.centerY(b) > maxY) continue;
        const d = Math.hypot(b.m.x - a.x, b.m.z - a.z);
        if (d < best) {
          best = d;
          target = b;
        }
      }
      let tx: number;
      let tz: number;
      if (target) {
        tx = target.m.x;
        tz = target.m.z;
      } else {
        a.angle += dt * (soul ? 0.5 : 1.2);
        const ring = soul ? 2 + 3.5 * soul.size : 2;
        tx = o.x + Math.sin(a.angle) * ring;
        tz = o.z + Math.cos(a.angle) * ring;
      }
      const dx = tx - a.x;
      const dz = tz - a.z;
      const d = Math.hypot(dx, dz);
      const reach = target ? this.h.radius(target) + 0.8 + (soul ? 1.5 * soul.size : 0) : 0.2;
      if (d > reach) {
        const step = Math.min(d - reach, ALLY_SPEED[a.kind] * dt);
        a.x += (dx / d) * step;
        a.z += (dz / d) * step;
      }
      if (a.e) {
        a.e.x = a.x;
        a.e.z = a.z;
        a.e.y = 0;
        if (d > 0.05) a.e.yaw = Math.atan2(dx, dz);
        a.e.y1 = target && d <= reach + 0.2 ? 1 : 0; // attacking (for the animation)
        if (soul) {
          // The soul also turns to the aim and swings while it does its charged move.
          const busy = this.soulBusy.get(a.owner.id);
          if (busy && t < busy.until) {
            a.e.yaw = Math.atan2(busy.x - a.x, busy.z - a.z);
            a.e.y1 = 1;
          }
          a.e.x2 = soul.size; // (the client draws it at this size and as this boss)
          a.e.z2 = a.idx ?? 0;
        }
      }
      if (target && d <= reach + 0.2 && t >= a.next) {
        a.next = t + (soul ? HON_BINH_FX.autoEvery : 0.8);
        const mul = soul ? HON_BINH_FX.autoMul * soul.power : RELIC.allyMul;
        this.h.damage(target, this.h.weaponDamage(a.owner) * mul, a.owner, t, { magic: true });
      }
    }
  }

  // --- helpers -------------------------------------------------------------------------------

  private near(x: number, z: number, r: number): MonsterBrain[] {
    return this.h.alive().filter((b) => Math.hypot(b.m.x - x, b.m.z - z) <= r + this.h.radius(b));
  }

  private count(id: string, what: string): number {
    const key = `${id}:${what}`;
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return n;
  }

  private root(b: MonsterBrain, seconds: number, t: number): void {
    b.stunUntil = Math.max(b.stunUntil, t + seconds * (isBoss(b.m.kind) ? 0.3 : 1));
  }

  private burn(b: MonsterBrain, by: GamePlayer, dps: number, seconds: number, t: number): void {
    if (b.m.state === 'DIE') return;
    b.burnUntil = Math.max(b.burnUntil, t + seconds);
    b.burnDps = Math.max(b.burnDps, dps);
    b.burnBy = by;
  }

  private push(b: MonsterBrain, fromX: number, fromZ: number, dist: number): void {
    if (isBoss(b.m.kind)) return;
    const dx = b.m.x - fromX;
    const dz = b.m.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    b.m.x += (dx / d) * dist;
    b.m.z += (dz / d) * dist;
  }
}
