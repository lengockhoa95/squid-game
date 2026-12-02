import { shopOffers, KEEP, MAP, MONSTERS, WEAPONS, isBoss, isWeaponId, parsePerks, parseShop, weaponPrice, sideOf, sidePoint, type Difficulty, type MonsterKind } from '@sp/shared';
import type { NPCBot, BotIO, NpcStrategy } from '../../npc/NPCBot.ts';
import type { Castle } from './Logic.ts';

const ATTACK_CHANCE: Record<Difficulty, number> = { EASY: 0.35, NORMAL: 0.6, HARD: 0.85, SMART: 0.95 };

/**
 * Castle bots: grab a better weapon, revive fallen teammates, then fight the monster closest to
 * the castle. They route through the gates (walls block straight lines), walk into range, face the
 * target and swing / shoot (aiming up at flyers). SMART/HARD step out of the dragon's fire.
 */
export class CastleStrategy implements NpcStrategy {
  private readonly game: Castle;

  /** Pickups each bot went for, and when it gives up on them. */
  private readonly chase = new Map<string, number>();
  private readonly bots = new Set<string>();
  /** Rough game clock (seconds), advanced by every bot's update share. */
  private clock = 0;

  constructor(game: Castle) {
    this.game = game;
  }

  /** Steer toward a point, routing through the gates / around the castle. */
  private go(bot: NPCBot, x: number, z: number): void {
    const s = bot.sim.state;
    const w = castleWaypoint(s.x, s.z, x, z);
    bot.steerTo(w.x, w.z);
  }

  update(bot: NPCBot, io: BotIO, dt: number): void {
    this.clock += dt / Math.max(1, this.bots.add(bot.id).size);
    const s = bot.sim.state;
    const view = this.game.view();
    const weapon = WEAPONS[isWeaponId(bot.state.weapon) ? bot.state.weapon : 'FIST'];

    // Weapon card between waves: pick one after a short "thinking" pause.
    const offer = this.game.offerOf(bot.id);
    // Thức Tỉnh: always awaken when a class is on offer.
    if (bot.state.classOffer !== '' && bot.chance(dt * 0.8)) {
      // Several classes on offer: a bot takes one at random.
      const list = bot.state.classOffer.split(',');
      this.game.handlePick(bot.id, list[Math.floor(bot.rng() * list.length)]!);
    }
    else if (offer.length > 0 && bot.chance(dt * 0.8)) {
      // Prefer upgrading the weapon, then a line that is closest to its ultimate.
      const perks = parsePerks(bot.state.perks);
      const pick = offer.includes('FORGE') && bot.chance(0.6) ? 'FORGE' : [...offer].sort((a, b) => (perks[b] ?? 0) - (perks[a] ?? 0))[0]!;
      this.game.handlePick(bot.id, bot.difficulty === 'EASY' ? offer[Math.floor(Math.random() * offer.length)]! : pick);
    }

    // Shopping between waves: the best weapon they can afford, a potion when hurt.
    if (bot.chance(dt * 0.6)) {
      const offers = shopOffers();
      const mine = isWeaponId(bot.state.weapon) ? weaponPrice(bot.state.weapon, bot.state.weaponTier) : 0;
      let best = -1;
      let bestPrice = mine;
      offers.forEach((o, i) => {
        if (!o) return;
        const price = weaponPrice(o.weapon, o.tier);
        if (price > bestPrice && price <= bot.state.gold) {
          best = i;
          bestPrice = price;
        }
      });
      if (best >= 0) this.game.handleBuy(bot.id, `W${best}`);
      else if (bot.state.hp < 60) this.game.handleBuy(bot.id, 'POTION');
    }

    // Downed: nothing to do but wait.
    if (bot.state.downed) return;
    // A teammate is down nearby: go and revive them (careful bots more eagerly).
    const helpRange = bot.difficulty === 'EASY' ? 6 : bot.difficulty === 'NORMAL' ? 12 : 20;
    const fallen = view.downed.filter((d) => d.id !== bot.id).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
    if (fallen && Math.hypot(fallen.x - s.x, fallen.z - s.z) < helpRange) {
      this.go(bot, fallen.x, fallen.z);
      if (Math.hypot(fallen.x - s.x, fallen.z - s.z) < 1) {
        bot.intent.dirX = 0;
        bot.intent.dirZ = 0;
      }
      return;
    }

    // A better weapon nearby (or bare-handed): go get it.
    // (Given up on after PICKUP_PATIENCE seconds: it may be somewhere it cannot climb to.)
    const now = this.clock;
    const better = view.pickups.filter((pk) => (weapon.id === 'FIST' || pk.tier > bot.state.weaponTier) && now < (this.chase.get(`${bot.id}:${pk.id}`) ?? Infinity));
    if (better.length > 0) {
      const pk = [...better].sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]!;
      if (Math.hypot(pk.x - s.x, pk.z - s.z) < 12) {
        const key = `${bot.id}:${pk.id}`;
        if (!this.chase.has(key)) this.chase.set(key, now + PICKUP_PATIENCE);
        this.go(bot, pk.x, pk.z);
        return;
      }
    }
    // Defend near the castle: don't wander off into the maze / lairs after monsters.
    const targets = view.monsters.filter((m) => m.state !== 'BURROW' && Math.max(Math.abs(m.x), Math.abs(m.z)) < MAP.wallOut + 12 && (m.y < 1.5 + s.y || weapon.ranged));
    if (targets.length === 0) {
      // Guard (inside) the gate this wave comes from.
      const main = Number(view.sides.split(',')[bot.state.slot % 2] ?? view.sides.split(',')[0] ?? bot.state.slot % 4);
      // Right at the doorway: standing there also repairs the gate.
      const g = sidePoint(Number.isFinite(main) ? main : bot.state.slot % 4, MAP.wallIn - 0.8, (bot.state.slot - 1.5) * 0.8);
      this.go(bot, g.x, g.z);
      return;
    }
    // Most urgent: the monster closest to the gate, ties broken by distance to us.
    const target = targets.reduce((a, b) => (urgency(b, s) > urgency(a, s) ? b : a));
    const info = MONSTERS[target.kind as MonsterKind];
    const dx = target.x - s.x;
    const dz = target.z - s.z;
    const d = Math.hypot(dx, dz);
    const careful = bot.difficulty === 'SMART' || bot.difficulty === 'HARD';
    if (target.kind === 'DRAGON' && target.state === 'BREATH' && careful && d < 9) {
      // Step sideways out of the fire.
      bot.steerTo(s.x + (-dz / (d || 1)) * 4, s.z + (dx / (d || 1)) * 4);
      return;
    }
    const want = weapon.ranged ? Math.min(weapon.range * 0.6, 9) : weapon.range + info.radius - 0.4;
    // Melee and standing well above it (stairs, a wall): get down first — step off away from the keep.
    if (!weapon.ranged && s.y > target.y + 1.3 && d < 4) {
      const out = Math.hypot(target.x, target.z) || 1;
      bot.steerTo(target.x + (target.x / out) * 3, target.z + (target.z / out) * 3);
      return;
    }
    this.go(bot, target.x, target.z);
    // A wall in the way: keep moving (round it / through the gate) instead of hitting the wall.
    if (d < want && this.game.canSee(bot, target)) {
      // In range: stop and attack toward it (aiming up at flyers).
      bot.intent.dirX *= 0.15;
      bot.intent.dirZ *= 0.15;
      if (bot.shouldThink(dt, 6) && bot.chance(ATTACK_CHANCE[bot.difficulty])) {
        const yaw = Math.atan2(dx, dz);
        const pitch = Math.atan2(this.game.aimHeight(target) - (s.y + 1), d);
        io.attack(yaw, pitch);
        if (bot.state.heroClass !== '' && bot.chance(0.2)) this.game.botSkill(bot.id, yaw, pitch);
      }
    }
    // Hop when stuck on a low wall.
    if (s.grounded && Math.hypot(s.vx, s.vz) < 0.5 && d > want && bot.chance(0.03)) bot.intent.jump = true;
  }
}

/** Monsters close to the castle (bombers above all) first, then the ones close to us. */
function urgency(m: { z: number; x: number; kind: string }, s: { x: number; z: number }): number {
  const toCastle = isBoss(m.kind) || m.kind === 'BAT' ? 30 : Math.max(Math.abs(m.x), Math.abs(m.z));
  return -toCastle - Math.hypot(m.x - s.x, m.z - s.z) * 0.6 + (m.kind === 'BOMBER' ? 8 : m.kind === 'SHAMAN' ? 10 : m.kind === 'THROWER' ? 6 : 0);
}

/** Inside the walls? */
function inside(x: number, z: number): boolean {
  return Math.max(Math.abs(x), Math.abs(z)) < MAP.wallIn;
}

/**
 * Next waypoint toward (tx, tz) around the castle: walls block straight lines, so leave / enter
 * through the gate on the target's side, and go round the corners outside.
 */
/** A bot gives up on a weapon pickup it has not reached in this long. */
const PICKUP_PATIENCE = 8;

export function castleWaypoint(x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  const meIn = inside(x, z);
  const goalIn = inside(tx, tz);
  if (meIn && goalIn) {
    // The keep stands in the middle of the yard: walk around it via its nearest corner.
    if (!segmentHitsKeep(x, z, tx, tz)) return { x: tx, z: tz };
    const k = KEEP.lowHalf + 1.6;
    const corners = [{ x: k, z: k }, { x: -k, z: k }, { x: k, z: -k }, { x: -k, z: -k }];
    const best = corners
      .filter((c) => !segmentHitsKeep(x, z, c.x, c.z) && Math.hypot(c.x - x, c.z - z) > 0.6)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) + Math.hypot(tx - a.x, tz - a.z) - Math.hypot(b.x - x, b.z - z) - Math.hypot(tx - b.x, tz - b.z))[0];
    return best ?? { x: tx, z: tz };
  }
  if (meIn !== goalIn) {
    // Through the gate on the outside point's side.
    const side = meIn ? sideOf(tx, tz) : sideOf(x, z);
    const inner = sidePoint(side, MAP.wallIn - 1.5, 0);
    const outer = sidePoint(side, MAP.wallOut + 1.5, 0);
    const first = meIn ? inner : outer;
    const second = meIn ? outer : inner;
    // On the way to the gate from inside: round the keep first if it stands in between.
    if (meIn && segmentHitsKeep(x, z, first.x, first.z)) return castleWaypoint(x, z, first.x, first.z);
    if (Math.hypot(first.x - x, first.z - z) > 1.2 && !nearDoor(x, z, side)) return first;
    return Math.hypot(second.x - x, second.z - z) > 1.2 ? second : { x: tx, z: tz };
  }
  // Both outside: if the straight line cuts through the castle, go via the nearest outside corner.
  if (!segmentHitsCastle(x, z, tx, tz)) return { x: tx, z: tz };
  const c = MAP.wallOut + 3.5;
  const corners = [{ x: c, z: c }, { x: -c, z: c }, { x: c, z: -c }, { x: -c, z: -c }];
  const best = corners
    .filter((k) => !segmentHitsCastle(x, z, k.x, k.z))
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) + Math.hypot(tx - a.x, tz - a.z) - Math.hypot(b.x - x, b.z - z) - Math.hypot(tx - b.x, tz - b.z))[0];
  return best ?? { x: tx, z: tz };
}

function nearDoor(x: number, z: number, side: number): boolean {
  const p = sidePoint(side, (MAP.wallIn + MAP.wallOut) / 2, 0);
  return Math.hypot(p.x - x, p.z - z) < MAP.door;
}

export function segmentHitsKeep(x0: number, z0: number, x1: number, z1: number): boolean {
  // A half-metre margin, unless we already stand inside it (right against the keep).
  const close = Math.abs(x0) < KEEP.lowHalf + 0.5 && Math.abs(z0) < KEEP.lowHalf + 0.5;
  const lim = KEEP.lowHalf + (close ? 0.05 : 0.5);
  for (let k = 1; k < 16; k++) {
    const f = k / 16;
    const x = x0 + (x1 - x0) * f;
    const z = z0 + (z1 - z0) * f;
    if (Math.abs(x) < lim && Math.abs(z) < lim) return true;
  }
  return false;
}

function segmentHitsCastle(x0: number, z0: number, x1: number, z1: number): boolean {
  const lim = MAP.wallOut - 0.3; // the wall itself (monsters at a gate stand just outside it)
  for (let k = 1; k < 12; k++) {
    const f = k / 12;
    const x = x0 + (x1 - x0) * f;
    const z = z0 + (z1 - z0) * f;
    if (Math.abs(x) < lim && Math.abs(z) < lim) return true;
  }
  return false;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
