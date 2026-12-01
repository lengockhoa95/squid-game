// Dev aid: how long one Thủ Thành server tick takes with a fixed crowd of monsters while 4 players
// keep attacking with Truyền thuyết weapons (avg / p99 / worst per crowd size).
// Usage: node server/scripts/tick-bench.ts [seconds per size]
import type { MonsterKind } from '@sp/shared';
import { Castle } from '../src/minigames/Castle/Logic.ts';
import { makeContext } from '../src/minigames/__tests__/helpers.ts';

const seconds = Number(process.argv[2] ?? 20);
const KINDS: MonsterKind[] = ['SKELETON', 'SLIME', 'BAT', 'ARCHER', 'SHIELD', 'WOLF', 'SPIDER', 'WASP', 'GHOST', 'THROWER', 'SHAMAN', 'YETI', 'SKULL', 'MOLE'];
const WEAPONS = ['BOW', 'MINIGUN', 'FROSTER', 'SWORD'];
type Spawner = { spawn(kind: MonsterKind, t: number, hpMul: number, side: number, at?: { x: number; z: number }): { m: { state: string } } };

for (const crowd of [50, 100, 150]) {
  const { ctx, players } = makeContext(4, 7);
  const game = new Castle();
  game.initialize(ctx);
  const g = game as unknown as Spawner & { brains?: unknown };
  players.forEach((p, i) => {
    p.sim.reset(i * 2 - 3, 20, 0);
    p.state.weapon = WEAPONS[i]!;
    p.state.bag = `${WEAPONS[i]}:3`;
    p.state.weaponTier = 3;
  });
  const dt = 1 / 60;
  let t = 0;
  const times: number[] = [];
  let k = 0;
  const live = () => (ctx.match.castle?.monsters.length ?? 0);
  for (let i = 0; i < seconds * 60; i++) {
    t += dt;
    // Keep the crowd topped up, spread around the castle.
    while (live() < crowd) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 16;
      g.spawn(KINDS[k++ % KINDS.length]!, t, 3, k % 4, { x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
    if (i % 18 === 0) for (const p of players) game.handleAttack(p.id, t, Math.random() * Math.PI * 2, 0);
    for (const p of players) p.state.hp = 100;
    const t0 = performance.now();
    for (const p of players) p.sim.tick(game.step!, t);
    game.update(dt, t);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`${crowd} monsters: avg ${avg.toFixed(2)} ms · p99 ${times[Math.floor(times.length * 0.99)]!.toFixed(2)} ms · max ${times[times.length - 1]!.toFixed(1)} ms`);
}
