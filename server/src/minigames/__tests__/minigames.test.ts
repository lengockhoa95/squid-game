import { describe, expect, it } from 'vitest';
import { BRIDGE, castleSpawn, RACE, RLGL, TILE_BROKEN, TILE_SAFE, bridgeFinishZ, bridgeRowZ, tileIndex } from '@sp/shared';
import { RedLightGreenLight } from '../RedLightGreenLight/Logic.ts';
import { GlassBridge } from '../GlassBridge/Logic.ts';
import { ObstacleRace } from '../ObstacleRace/Logic.ts';
import { hold, makeContext, run } from './helpers.ts';

describe('Red Light Green Light', () => {
  it('catches a player who keeps moving after the grace period of a red light', () => {
    const { ctx, players } = makeContext(2);
    const game = new RedLightGreenLight();
    game.initialize(ctx);
    game.start();
    let t = 0;
    // Run until the light turns red, with p0 walking constantly and p1 standing still.
    while (game.publicLight.light !== 'RED') {
      players[0]!.sim.enqueue({ s: players[0]!.sim.nextSeq, i: [0, -1, 0] });
      t = run(game, players, t, 1 / 60);
    }
    for (let i = 0; i < 60; i++) {
      players[0]!.sim.enqueue({ s: players[0]!.sim.nextSeq, i: [0, -1, 0] });
      t = run(game, players, t, 1 / 60);
    }
    expect(players[0]!.state.roundState).toBe('OUT');
    expect(players[1]!.state.roundState).toBe('ACTIVE');
  });

  it('does not punish movement within the grace window', () => {
    const { ctx, players } = makeContext(1);
    const game = new RedLightGreenLight();
    game.initialize(ctx);
    let t = 0;
    while (game.publicLight.light !== 'RED') {
      players[0]!.sim.enqueue({ s: players[0]!.sim.nextSeq, i: [0, -1, 0] });
      t = run(game, players, t, 1 / 60);
    }
    // React within the grace period: stop sending forward input (character brakes).
    t = run(game, players, t, (RLGL.graceMs + 200) / 1000);
    expect(players[0]!.state.roundState).toBe('ACTIVE');
  });

  it('marks players crossing the finish line as FINISHED and passes them', () => {
    const { ctx, players } = makeContext(1);
    const game = new RedLightGreenLight();
    game.initialize(ctx);
    players[0]!.sim.reset(0, RLGL.finishZ - 0.5, Math.PI);
    run(game, players, 0, 0.1);
    expect(players[0]!.state.roundState).toBe('FINISHED');
    expect(game.finish().passed.has('p0')).toBe(true);
  });
});

describe('Glass Bridge', () => {
  /** Stand a player on a tile (as if they just landed there). */
  function standOn(p: { sim: { reset(x: number, z: number, yaw: number): void } }, row: number, side: number) {
    p.sim.reset(BRIDGE.tileX[side as 0 | 1 | 2], bridgeRowZ(row), Math.PI);
  }

  it('3 tiles per row: landing on the breaking one drops you and reveals the rest', () => {
    const { ctx, players, match } = makeContext(2, 7);
    const game = new GlassBridge();
    game.initialize(ctx);
    expect(match.bridge!.rows).toBe(5); // 2 players → max(5, 2 + 3)
    expect(match.bridge!.tiles.length).toBe(5 * 3);
    const broken = (game as unknown as { brokenSide: number[] }).brokenSide[0]!;

    standOn(players[0]!, 0, broken);
    run(game, players, 0, 2);
    expect(players[0]!.state.roundState).toBe('OUT');
    for (let side = 0; side < 3; side++) {
      expect(match.bridge!.tiles[tileIndex(0, side)]).toBe(side === broken ? TILE_BROKEN : TILE_SAFE);
    }
    standOn(players[1]!, 0, (broken + 1) % 3);
    run(game, players, 2, 0.5);
    expect(players[1]!.state.score).toBe(1);
    expect(players[1]!.state.roundState).toBe('ACTIVE');
  });

  it('players walk on the start platform and finish on the far platform', () => {
    const { ctx, players, match } = makeContext(2, 3);
    const game = new GlassBridge();
    game.initialize(ctx);
    run(game, players, 0, 1);
    expect(players[0]!.state.roundState).toBe('ACTIVE'); // standing on the start platform
    players[1]!.sim.reset(0, bridgeFinishZ(match.bridge!.rows) - 2, Math.PI);
    run(game, players, 1, 0.2);
    expect(players[1]!.state.roundState).toBe('FINISHED');
    expect(game.finish().passed.has('p1')).toBe(true);
  });
});

describe('Obstacle Race', () => {
  it('respawns fallen players at their last checkpoint instead of eliminating them', () => {
    const { ctx, players } = makeContext(1);
    const game = new ObstacleRace();
    game.initialize(ctx);
    players[0]!.sim.reset(0, 12.6, Math.PI); // inside the first gap, past checkpoint 30 only
    run(game, players, 0, 2);
    expect(players[0]!.state.roundState).toBe('ACTIVE');
    expect(players[0]!.sim.state.y).toBeGreaterThanOrEqual(0);
    expect(players[0]!.sim.state.z).toBeGreaterThan(13.6); // back on the first segment
  });

  it('when everyone finishes, the slowest finisher fails', () => {
    const { ctx, players } = makeContext(2);
    const game = new ObstacleRace();
    game.initialize(ctx);
    players[0]!.sim.reset(0, RACE.finishZ - 0.5, Math.PI);
    run(game, players, 0, 0.1);
    players[1]!.sim.reset(2, RACE.finishZ - 0.5, Math.PI);
    run(game, players, 1, 0.1);
    const outcome = game.finish();
    expect(outcome.passed.has('p0')).toBe(true);
    expect(outcome.passed.has('p1')).toBe(false);
  });
});

describe('Floor Collapse', () => {
  it('tiles crack under a player, drop after the delay, and the player falls to the next floor', async () => {
    const { FloorCollapse } = await import('../FloorCollapse/Logic.ts');
    const { COLLAPSE, TILE_CRACKING, TILE_GONE, tileAt, layerTop } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new FloorCollapse();
    game.initialize(ctx);
    const p = players[0]!;
    run(game, players, 0, 0.1);
    const under = tileAt(p.sim.state.x, p.sim.state.y, p.sim.state.z);
    expect(under).toBeGreaterThanOrEqual(0);
    expect(match.collapse!.tiles[under]).toBe(TILE_CRACKING);
    run(game, players, 0.1, COLLAPSE.crackSeconds + 0.95); // standing still: the tile drops, we land a floor lower
    expect(match.collapse!.tiles[under]).toBe(TILE_GONE);
    expect(p.sim.state.y).toBeCloseTo(layerTop(1), 1);
    expect(p.state.roundState).toBe('ACTIVE');
  });

  it('falling through the last floor is out; survivors rank first and pass', async () => {
    const { FloorCollapse } = await import('../FloorCollapse/Logic.ts');
    const { COLLAPSE } = await import('@sp/shared');
    const { ctx, players } = makeContext(3);
    const game = new FloorCollapse();
    game.initialize(ctx);
    players[1]!.sim.state.y = COLLAPSE.killY - 1;
    run(game, players, 0, 0.05);
    players[2]!.sim.state.y = COLLAPSE.killY - 1;
    run(game, players, 1, 0.05);
    expect(players[1]!.state.roundState).toBe('OUT');
    expect(game.isFinished()).toBe(true); // one left standing
    const outcome = game.finish();
    expect(outcome.ranking).toEqual(['p0', 'p2', 'p1']);
    expect([...outcome.passed]).toEqual(['p0']);
  });

  it('Mạng Phụ puts a falling player back on a solid tile', async () => {
    const { FloorCollapse } = await import('../FloorCollapse/Logic.ts');
    const { COLLAPSE } = await import('@sp/shared');
    const { ctx, players } = makeContext(2);
    let lives = 1;
    const game = new FloorCollapse();
    game.initialize({ ...ctx, tryRescue: () => (lives-- > 0) });
    players[0]!.sim.state.y = COLLAPSE.killY - 1;
    run(game, players, 0, 0.05);
    expect(players[0]!.state.roundState).toBe('ACTIVE');
    expect(players[0]!.sim.state.y).toBeGreaterThan(-1);
  });
});

describe('Tower Climb', () => {
  it('reaching the top platform finishes; lava below you is out', async () => {
    const { TowerClimb } = await import('../TowerClimb/Logic.ts');
    const { TOWER, TOWER_PLATFORMS, platformCenter, lavaHeight } = await import('@sp/shared');
    const { ctx, players } = makeContext(2);
    const game = new TowerClimb();
    game.initialize(ctx);
    const top = TOWER_PLATFORMS[TOWER.platforms - 1]!;
    const c = platformCenter(top, 1);
    players[0]!.sim.reset(c.x, c.z, 0);
    players[0]!.sim.state.y = top.y;
    run(game, players, 1, 0.1);
    expect(players[0]!.state.roundState).toBe('FINISHED');
    // Player 1 stands on the ground floor: once the lava is above y=0 they burn.
    let t = 1;
    while (lavaHeight(t) < 0.1) t += 0.5;
    run(game, players, t, 0.1);
    expect(players[1]!.state.roundState).toBe('OUT');
    const outcome = game.finish();
    expect(outcome.ranking[0]).toBe('p0');
    expect(outcome.passed.has('p0')).toBe(true);
  });

  it('ghost platforms vanish from the collision world and come back', async () => {
    const { TOWER_PLATFORMS, createTowerWorld, updateTowerWorld, ghostIsSolid } = await import('@sp/shared');
    const tw = createTowerWorld();
    const ghost = TOWER_PLATFORMS.find((p) => p.kind === 'ghost')!;
    let sawSolid = false;
    let sawGone = false;
    for (let t = 0; t < 6; t += 0.1) {
      updateTowerWorld(tw, t);
      const away = tw.platforms[ghost.index]!.minX > 1e5;
      expect(away).toBe(!ghostIsSolid(ghost, t));
      if (away) sawGone = true;
      else sawSolid = true;
    }
    expect(sawSolid && sawGone).toBe(true);
  });
});

describe('Maze', () => {
  it('generates the same maze for a seed, with every cell reachable from the exit', async () => {
    const { MAZE, MAZE_EXIT_COL, generateMaze, mazeDistances } = await import('@sp/shared');
    const a = generateMaze(1234);
    expect(generateMaze(1234)).toEqual(a);
    expect(generateMaze(99)).not.toEqual(a);
    const dist = mazeDistances(a, 0, MAZE_EXIT_COL);
    expect([...dist].every((d) => d >= 0)).toBe(true);
    expect(dist.length).toBe(MAZE.rows * MAZE.cols);
  });

  it('the minotaur catches a player who stands still; the exit gate finishes', async () => {
    const { MazeRun } = await import('../Maze/Logic.ts');
    const { MAZE, MAZE_EXIT_Z } = await import('@sp/shared');
    const { ctx, players } = makeContext(2);
    const game = new MazeRun();
    game.initialize(ctx);
    players[1]!.sim.reset(players[1]!.sim.state.x, MAZE_EXIT_Z - 0.5, Math.PI);
    run(game, players, 0, 0.1);
    expect(players[1]!.state.roundState).toBe('FINISHED');
    run(game, players, 0.1, MAZE.minotaurDelay + 8);
    expect(players[0]!.state.roundState).toBe('OUT');
    expect(game.finish().details.get('p0')).toBe('Bị Minotaur bắt');
  });
});

describe('Parkour', () => {
  it('jump pads launch, the conveyor drags you back', async () => {
    const { PARKOUR, PARKOUR_STATIC, createCharacterState, createParkourWorld, parkourStep, MOVEMENT } = await import('@sp/shared');
    const step = parkourStep(createParkourWorld(), MOVEMENT.radius);
    const pad = PARKOUR_STATIC.find((b) => b.kind === 'pad')!;
    const s = createCharacterState(0, (pad.minZ + pad.maxZ) / 2);
    s.y = pad.top;
    step(s, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, 0);
    expect(s.vy).toBeGreaterThan(PARKOUR.padLaunch - 1);
    const belt = PARKOUR_STATIC.find((b) => b.kind === 'conveyor')!;
    const c = createCharacterState(0, (belt.minZ + belt.maxZ) / 2);
    c.y = belt.top;
    const z0 = c.z;
    for (let i = 0; i < 60; i++) step(c, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, i / 60);
    expect(c.z - z0).toBeGreaterThan(PARKOUR.conveyorSpeed * 0.9);
  });

  it('falling respawns at the last checkpoint (at its height); crossing the line finishes', async () => {
    const { Parkour } = await import('../Parkour/Logic.ts');
    const { PARKOUR } = await import('@sp/shared');
    const { ctx, players } = makeContext(2);
    const game = new Parkour();
    game.initialize(ctx);
    const p = players[0]!;
    p.sim.reset(0, -50, Math.PI);
    p.sim.state.y = PARKOUR.deck;
    run(game, players, 0, 0.1); // stood on the high deck
    p.sim.state.y = PARKOUR.killY - 1;
    run(game, players, 0.1, 1 / 60);
    expect(p.sim.state.z).toBeCloseTo(-47.5, 1);
    expect(p.sim.state.y).toBeCloseTo(PARKOUR.deck, 1);
    players[1]!.sim.reset(0, PARKOUR.finishZ - 0.5, Math.PI);
    run(game, players, 1, 0.1);
    expect(players[1]!.state.roundState).toBe('FINISHED');
  });
});

describe('Ice Race', () => {
  it('ice has little grip: you keep sliding after letting go', async () => {
    const { createCharacterState, createIceWorld, iceStep, ICE_MOVEMENT, MOVEMENT } = await import('@sp/shared');
    expect(ICE_MOVEMENT.decel).toBeLessThan(MOVEMENT.decel / 10);
    const step = iceStep(createIceWorld());
    const s = createCharacterState(0, 30);
    s.vz = -8;
    for (let i = 0; i < 60; i++) step(s, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, 0);
    expect(Math.abs(s.vz)).toBeGreaterThan(5); // still sliding a second later
  });

  it('progress follows the track; falling respawns on the track', async () => {
    const { IceRace } = await import('../IceRace/Logic.ts');
    const { ICE, iceProgress } = await import('@sp/shared');
    expect(iceProgress(0, 34)).toBeCloseTo(0, 5);
    expect(iceProgress(24, 2)).toBeCloseTo(32 + 24, 5);
    const { ctx, players } = makeContext(1);
    const game = new IceRace();
    game.initialize(ctx);
    players[0]!.sim.state.y = ICE.killY - 1;
    run(game, players, 0, 1 / 60);
    expect(players[0]!.sim.state.y).toBe(0);
  });
});

describe('Lucky Doors', () => {
  it('fake doors bounce you back and get revealed; real doors let you through', async () => {
    const { LuckyDoors } = await import('../LuckyDoors/Logic.ts');
    const { DOORS, DOOR_FAKE, DOOR_REAL, doorRowZ, doorX } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new LuckyDoors();
    game.initialize(ctx);
    const real = (game as unknown as { real: boolean[][] }).real[0]!;
    expect(real.filter(Boolean)).toHaveLength(DOORS.realPerRow);
    const fakeK = real.indexOf(false);
    const realK = real.indexOf(true);
    const [a, b] = players as [typeof players[0], typeof players[0]];
    a.sim.reset(doorX(fakeK), doorRowZ(0) + 1, Math.PI);
    b.sim.reset(doorX(realK), doorRowZ(0) + 1, Math.PI);
    hold(a, 0, -1, 1);
    hold(b, 0, -1, 1);
    run(game, players, 0, 1);
    expect(match.doors!.tiles[fakeK]).toBe(DOOR_FAKE);
    expect(a.sim.state.z).toBeGreaterThan(doorRowZ(0)); // still in front of the wall
    expect(match.doors!.tiles[realK]).toBe(DOOR_REAL);
    expect(b.state.score).toBe(1);
  });
});

describe('Paint', () => {
  it('walking paints cells; stepping on a rival cell steals it; fewest cells fails', async () => {
    const { Paint } = await import('../Paint/Logic.ts');
    const { paintCellAt } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new Paint();
    game.initialize(ctx);
    for (let i = 0; i < 90; i++) {
      hold(players[0]!, 1, 0, 1 / 60); // one input per tick, like a client
      run(game, players, i / 60, 1 / 60);
    }
    expect(players[0]!.state.score).toBeGreaterThan(4);
    const cell = paintCellAt(players[0]!.sim.state.x, players[0]!.sim.state.z);
    expect(match.paint!.cells[cell]).toBe(players[0]!.state.slot + 1);
    players[1]!.sim.reset(players[0]!.sim.state.x, players[0]!.sim.state.z, 0);
    run(game, players, 1.5, 0.1);
    expect(match.paint!.cells[cell]).toBe(players[1]!.state.slot + 1);
    const outcome = game.finish();
    expect(outcome.passed.size).toBe(1);
    expect(outcome.passed.has(outcome.ranking[0]!)).toBe(true);
  });
});

describe('Zombie', () => {
  it('patient zero appears, touching infects, survivors pass', async () => {
    const { ZombieInfection } = await import('../Zombie/Logic.ts');
    const { TEAM_ZOMBIE, ZOMBIE } = await import('@sp/shared');
    const { ctx, players } = makeContext(3);
    const game = new ZombieInfection();
    game.initialize(ctx);
    run(game, players, 0, ZOMBIE.outbreakAt + 0.1);
    const zombies = players.filter((p) => p.state.team === TEAM_ZOMBIE);
    expect(zombies).toHaveLength(1);
    expect(zombies[0]!.state.moveMul).toBeCloseTo(ZOMBIE.speedMul, 5);
    const z = zombies[0]!;
    const victim = players.find((p) => p !== z)!;
    victim.sim.reset(z.sim.state.x + 0.5, z.sim.state.z, 0);
    run(game, players, ZOMBIE.outbreakAt + ZOMBIE.infectCooldown + 0.2, 0.1);
    expect(victim.state.team).toBe(TEAM_ZOMBIE);
    const outcome = game.finish();
    const survivor = players.find((p) => p.state.team !== TEAM_ZOMBIE)!;
    expect([...outcome.passed]).toEqual([survivor.id]);
  });
});

describe('Rope Climb', () => {
  it('planks sway with time, gusts push sideways, falls respawn on the highest station reached', async () => {
    const { RopeClimb } = await import('../RopeClimb/Logic.ts');
    const { ROPE, plankOffset, windAt, stationCenter } = await import('@sp/shared');
    expect(plankOffset(0, 3, 0)).not.toBeCloseTo(plankOffset(0, 3, 1), 2);
    const gusts = Array.from({ length: 120 }, (_, i) => windAt(i / 10)).filter((w) => Math.abs(w) > 0.5);
    expect(gusts.length).toBeGreaterThan(0);
    const { ctx, players } = makeContext(2);
    const game = new RopeClimb();
    game.initialize(ctx);
    const c = stationCenter(2);
    players[0]!.sim.reset(c.x, c.z, Math.PI);
    players[0]!.sim.state.y = c.y;
    run(game, players, 0, 0.1);
    expect(players[0]!.state.score).toBe(2);
    players[0]!.sim.state.y = ROPE.killY - 1;
    run(game, players, 0.1, 1 / 60);
    expect(players[0]!.sim.state.z).toBeCloseTo(c.z, 1);
  });
});

describe('Shark Swim', () => {
  it('swimming is slower than walking; a shark next to a swimmer bites; reaching the island passes', async () => {
    const { SharkSwim } = await import('../SharkSwim/Logic.ts');
    const { SEA, SWIM_MOVEMENT, MOVEMENT } = await import('@sp/shared');
    expect(SWIM_MOVEMENT.walkSpeed).toBeLessThan(MOVEMENT.walkSpeed);
    const { ctx, players, match } = makeContext(2);
    const game = new SharkSwim();
    game.initialize(ctx);
    expect(match.sea!.sharks.length).toBe(SEA.sharks);
    const [a, b] = players as [typeof players[0], typeof players[0]];
    const shark = match.sea!.sharks[0]!;
    a.sim.reset(shark.x, shark.z, Math.PI);
    a.sim.state.y = SEA.swimY;
    run(game, players, 0, 0.05);
    expect(a.state.roundState).toBe('OUT');
    b.sim.reset(0, SEA.islandZ - 3, Math.PI);
    run(game, players, 0.05, 0.1);
    expect(b.state.roundState).toBe('FINISHED');
    expect(game.finish().details.get('p0')).toContain('cá mập');
  });
});

/** Thủ Thành tests written for the old start: put everyone back down in the courtyard. */
function groundStart(players: Array<{ state: { slot: number }; sim: { reset(x: number, z: number, yaw: number): void } }>): void {
  for (const p of players) {
    const s = castleSpawn(p.state.slot);
    p.sim.reset(s.x, s.z, s.yaw);
  }
}

describe('Castle (Thủ Thành)', () => {
  it('waves follow the host setting: two normal waves then a boss, the last wave always Thiên Đế', async () => {
    const { castleWave, isBossWave, castleWaveCount } = await import('@sp/shared');
    expect(castleWaveCount(15)).toBe(15);
    expect(castleWaveCount(7)).toBe(10); // unknown values fall back to the default
    expect(isBossWave(3) && isBossWave(6) && isBossWave(9) && !isBossWave(4) && !isBossWave(5)).toBe(true);
    expect(isBossWave(10, 10)).toBe(true); // the last wave, even off the rhythm
    const { isBoss, MID_BOSSES } = await import('@sp/shared');
    // Mid bosses in the match's order (default: the listed one); the final wave is always Thiên Đế.
    expect(castleWave(3, 4, 15)[0]!.kind).toBe(MID_BOSSES[0]);
    expect(castleWave(6, 4, 15)[0]!.kind).toBe(MID_BOSSES[1]);
    expect(castleWave(10, 4, 10)[0]!.kind).toBe('THIEN_DE');
    expect(castleWave(3, 4, 15, undefined, ['DRAGON', 'COLOSSUS'])[0]!.kind).toBe('DRAGON');
    expect(castleWave(4, 4).some((s) => isBoss(s.kind))).toBe(false);
    expect(castleWave(9, 4)[0]!.hpMul).toBeGreaterThan(castleWave(1, 4)[0]!.hpMul);
  });

  it('right click damages the monster in front; kills score; a cleared wave deals weapon cards', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    match.castleWaves = 5;
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players); // (these start down in the courtyard, not on the keep roof)
    expect(match.castle!.waves).toBe(5);
    let t = run(game, players, 0, CASTLE.prepSeconds + 0.1);
    expect(match.castle!.wave).toBe(1);
    t = run(game, players, t, 3); // let the slimes spawn
    const p = players[0]!;
    // Kill every monster by standing in front of it and attacking.
    for (let guard = 0; guard < 400 && (match.castle!.monsters.some((m) => m.state !== 'DIE') || match.castle!.breakUntil === 0); guard++) {
      const m = match.castle!.monsters.find((mm) => mm.state !== 'DIE');
      // Keep the tester standing (monsters hit back hard now).
      p.state.downed = false;
      p.state.stunUntil = 0;
      p.state.hp = 100;
      p.state.weapon = ''; // fists (picked-up weapons have other cooldowns)
      if (m) {
        p.sim.reset(m.x, m.z - 1, 0); // facing +z, toward the monster
        const before = m.hp;
        game.handleAttack(p.id, t);
        if (before > 0) expect(m.hp).toBeLessThan(before);
      }
      t = run(game, players, t, 0.8);
    }
    expect(p.state.score).toBeGreaterThan(0);
    expect(match.castle!.breakUntil).toBeGreaterThan(t);
    const offer = game.offerOf(p.id);
    expect(offer.length).toBeGreaterThan(0);
    game.handlePick(p.id, offer[0]!);
    expect(p.state.perkOffer).toBe('');
    expect(p.state.perks !== '' || p.state.weaponTier > 0).toBe(true);
  });

  it('weapon stats scale with rarity and cards; maxed lines unlock ultimates', async () => {
    const { weaponStats, ultimatesFor, WEAPONS } = await import('@sp/shared');
    const base = weaponStats('SWORD', 0, {});
    expect(base.damage).toBe(WEAPONS.SWORD.damage);
    expect(weaponStats('SWORD', 3, {}).damage).toBeGreaterThan(base.damage * 1.6);
    expect(weaponStats('SWORD', 0, { HASTE: 3 }).cooldown).toBeLessThan(base.cooldown);
    expect(ultimatesFor({ POWER: 2 }, 'SWORD', 0)).toEqual([]);
    expect(ultimatesFor({ POWER: 3 }, 'SWORD', 0)).toEqual(['POWER']);
    expect(ultimatesFor({}, 'BOW', 3)).toEqual(['REACH']); // Truyền thuyết weapons have their own
  });

  it('weapon bag: pickups go into the bag, 1–4 switches, worse copies are left on the ground', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { WeaponPickup } = await import('@sp/shared/schema');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    const put = (id: number, weapon: string, tier: number, x: number) => {
      const pk = new WeaponPickup();
      pk.id = id;
      pk.weapon = weapon;
      pk.tier = tier;
      pk.x = x;
      pk.z = 0;
      match.castle!.pickups.push(pk);
    };
    put(900, 'GUN', 2, 0);
    p.sim.reset(0, 0, 0);
    let t = run(game, players, 0, 0.1);
    expect(p.state.weapon).toBe('GUN');
    expect(p.state.weaponTier).toBe(2);
    put(901, 'SWORD', 0, 4);
    p.sim.reset(4, 0, 0);
    t = run(game, players, t + 2, 0.1);
    // New weapons go into the bag; the one in hand stays; 1–4 switches between them.
    expect(p.state.weapon).toBe('GUN');
    expect(p.state.bag).toBe('GUN:2,SWORD:0');
    game.handleSwap(p.id, 1);
    expect(p.state.weapon).toBe('SWORD');
    game.handleSwap(p.id, 0);
    expect(p.state.weapon).toBe('GUN');
    expect(p.state.weaponTier).toBe(2);
    // A worse copy of something you own stays on the ground.
    put(902, 'GUN', 1, 8);
    p.sim.reset(8, 0, 0);
    run(game, players, t + 4, 0.1);
    expect(match.castle!.pickups.some((pk) => pk.id === 902)).toBe(true);
  });

  it('attacks follow the aim (even behind you); lightning, wind and darkness hit monsters, not players', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    let t = run(game, players, 0, CASTLE.prepSeconds + 12);
    const [a, b] = players as [typeof players[0], typeof players[0]];
    const m = match.castle!.monsters.find((mm) => mm.state !== 'DIE')!;
    // Facing away (+z) but aiming at the monster behind (−z).
    a.sim.reset(m.x, m.z + 1.2, 0);
    const hp = m.hp;
    game.handleAttack(a.id, t, Math.PI);
    expect(m.hp).toBeLessThan(hp);
    // Lightning at the monster: damages + stuns it; the other player nearby is untouched.
    b.sim.reset(m.x + 1, m.z, 0);
    const hp2 = m.hp;
    expect(game.elementCast('THUNDER', a.id, m.x, m.z, t)).toBeTruthy();
    expect(m.hp).toBeLessThan(hp2);
    expect(b.state.stunUntil ?? 0).toBe(0);
    t = run(game, players, t, 0.1);
    if (m.state !== 'DIE') expect(m.state).toBe('STUN');
    // Earth / water keep their normal effect (the game reacts to the pillar / puddle).
    expect(game.elementCast('EARTH', a.id, 0, 0, t)).toBeTruthy(); // every element is handled here (5 levels)
  });

  it('health: monsters hurt, at 0 you go down; a teammate standing next to you revives you', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { PLAYER_HP } = await import('@sp/shared');
    const { ctx, players } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players); // (these start down in the courtyard, not on the keep roof)
    const [a, b] = players as [typeof players[0], typeof players[0]];
    expect(a.state.hp).toBe(PLAYER_HP.max);
    // Hurt a to 0 through the private helper (what monsters do on contact).
    (game as unknown as { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void }).hurt(a, 999, 0, 0, 1, 0, 0);
    expect(a.state.downed).toBe(true);
    // b stands next to a long enough: a gets back up.
    b.sim.reset(a.sim.state.x + 0.5, a.sim.state.z, 0);
    run(game, players, 1, PLAYER_HP.reviveSeconds + 0.3);
    expect(a.state.downed).toBe(false);
    expect(a.state.hp).toBe(PLAYER_HP.reviveHp);
  });

  it('map (4 sides): pit holes, the moat slows, pads and stairs lead up, doorways let players into the yard', async () => {
    const sh = await import('@sp/shared');
    const { castleStep, createCastleWorld, applyPitTiles, pitTileBox, PIT_GONE, PIT_TILE_COUNT, padPoint, sidePoint, WALL_TOP, CASTLE_TOWER_TOP, KEEP_TOP, KEEP, MOAT, MAP } = sh;
    const createCharacter = sh.createCharacterState;
    const cw = createCastleWorld();
    const step = castleStep(cw);
    const walk = (s: ReturnType<typeof createCharacter>, dx: number, dz: number, sec: number) => {
      for (let i = 0; i < Math.round(sec * 60); i++) step(s, { dirX: dx, dirZ: dz, jump: false }, 1 / 60, 0);
    };
    // Pit: a dropped tile is a hole.
    const tiles = new Array(PIT_TILE_COUNT).fill(0);
    tiles[37] = PIT_GONE;
    applyPitTiles(cw, tiles);
    const box = pitTileBox(37);
    const faller = createCharacter((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2);
    walk(faller, 0, 0, 1);
    expect(faller.y).toBeLessThan(-1);
    // Moat (north side, off the bridge) is slower than dry land.
    const mid = (MOAT.rIn + MOAT.rOut) / 2;
    const wade = createCharacter(sidePoint(0, mid, 8).x, sidePoint(0, mid, 8).z);
    const dry = createCharacter(sidePoint(0, MOAT.rOut + 2.5, 8).x, sidePoint(0, MOAT.rOut + 2.5, 8).z);
    const x0 = wade.x;
    const x1 = dry.x;
    walk(wade, 1, 0, 0.5);
    walk(dry, 1, 0, 0.5);
    expect(wade.x - x0).toBeLessThan((dry.x - x1) * 0.75);
    // Jump pad → on the wall walkway.
    const pad = createCharacter(padPoint(2).x, padPoint(2).z);
    let top = 0;
    for (let i = 0; i < 150; i++) {
      step(pad, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, 0);
      if (pad.grounded) top = Math.max(top, pad.y);
    }
    expect(top).toBeCloseTo(WALL_TOP, 1);
    // South doorway: walk straight in from outside, stopped by the keep.
    const walker = createCharacter(0, MAP.wallOut + 4.5);
    walk(walker, 0, -1, 3);
    expect(walker.z).toBeLessThan(MAP.wallIn);
    expect(walker.z).toBeGreaterThan(KEEP.lowHalf);
    // Yard stairs (north side, lateral −8.4…−6) up to the walkway, then on to the corner tower top.
    const climber = createCharacter(sidePoint(0, MAP.wallIn - 5.5, -7.2).x, sidePoint(0, MAP.wallIn - 5.5, -7.2).z);
    walk(climber, 0, -1, 0.95); // north = −z
    expect(climber.y).toBeCloseTo(WALL_TOP, 1);
    walk(climber, 1, 0, 3.8); // along the walkway toward +x, over the doorway, up the tower stairs
    expect(climber.y).toBeCloseTo(CASTLE_TOWER_TOP, 1);
    // Keep: east stairs up to the terrace, then the north flight to the roof.
    const keeper = createCharacter(KEEP.lowHalf + 0.7, KEEP.lowHalf - 0.2);
    walk(keeper, 0, -1, (KEEP.lowHalf * 2) / 6 + 0.1);
    expect(keeper.y).toBeCloseTo(CASTLE_TOWER_TOP, 1);
    keeper.x = KEEP.lowHalf - 0.05;
    keeper.z = -(KEEP.highHalf + KEEP.lowHalf) / 2;
    walk(keeper, -1, 0, (KEEP.lowHalf - 0.05 + KEEP.highHalf - 0.5) / 6.5); // up the roof flight, to its top step
    walk(keeper, 0, 1, 0.5);
    expect(keeper.y).toBeCloseTo(KEEP_TOP, 1);
  });

  it('grappling hook reels you up onto the ledge you aim at; ranged shots aimed up hit a flyer', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, CASTLE_TOWER_TOP, HOOK } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const p = players[0]!;
    // Standing in the yard south of the keep, aiming at its wall (north, slightly up).
    p.sim.reset(0, 9, Math.PI);
    game.handleHook(p.id, 1, Math.PI, 0.35);
    expect(p.state.hookUntil).toBeGreaterThan(1);
    // In a match the step is wrapped with effectStep (statuses, the hook pull).
    const { effectStep, createElementField } = await import('@sp/shared');
    const wrapped = effectStep(game.step!, createElementField(), p.state, p.id);
    for (let i = 0; i < 72; i++) wrapped(p.sim.state, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, 1 + i / 60);
    expect(p.sim.state.y).toBeCloseTo(CASTLE_TOWER_TOP, 1);
    // Cooldown.
    const until = p.state.hookUntil;
    game.handleHook(p.id, 2, Math.PI, 0.35);
    expect(p.state.hookUntil).toBe(until);
    expect(HOOK.cooldown).toBeGreaterThan(1);
    // A bat flying high: a level shot misses, an upward shot hits.
    let t = run(game, players, 2.2, CASTLE.prepSeconds + 12);
    // A bat in the open yard east of the keep (placed, so walls never get in the way).
    const bat = (game as unknown as { spawn(kind: string, t: number, hpMul: number, side: number, at?: { x: number; z: number }): { m: { x: number; z: number; y: number; hp: number }; stunUntil: number } }).spawn('BAT', t, 5, 1, { x: 9, z: 0 });
    bat.stunUntil = t + 99;
    const m = bat.m;
    p.state.weapon = 'GUN';
    p.sim.reset(m.x, m.z + 8, Math.PI);
    m.y = 6;
    const hp = m.hp;
    game.handleAttack(p.id, t, Math.PI, 0);
    expect(m.hp).toBe(hp);
    t += 1;
    m.y = 6;
    game.handleAttack(p.id, t, Math.PI, Math.atan2(6 + 0.45 - 1, 8));
    expect(m.hp).toBeLessThan(hp);
  });

  it('gates: monsters break a gate, then attack the keep; shields block frontal hits', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, MAP, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.sim.reset(0, 0, 0);
    p.sim.state.y = 30; // out of reach (no fighting): just watch
    let t = run(game, players, 0, CASTLE.prepSeconds + 1);
    const castle = match.castle!;
    // Keep everything alive and close to gates.
    t = run(game, players, t, 40);
    expect(castle.gates.some((g) => g < CASTLE.gateHp)).toBe(true);
    // Shield: hit from the front barely hurts, from behind fully.
    const sh = (game as unknown as { spawn(k: string, t: number, hp: number, side: number, at?: { x: number; z: number }): { m: { hp: number; yaw: number; x: number; z: number } } }).spawn('SHIELD', t, 10, 0, sidePoint(0, 25, 0));
    sh.m.yaw = 0; // facing +z (toward the castle from the north)
    const hp = sh.m.hp;
    p.sim.state.y = 0;
    // (Wasps may have stung the watcher: stand them back up.)
    p.state.downed = false;
    p.state.hp = 100;
    p.state.stunUntil = 0;
    p.sim.reset(sh.m.x, sh.m.z + 1.5, Math.PI);
    t += 1;
    game.handleAttack(p.id, t, Math.PI, 0);
    const front = hp - sh.m.hp;
    p.sim.reset(sh.m.x, sh.m.z - 1.5, 0);
    t += 1;
    game.handleAttack(p.id, t, 0, 0);
    const back = hp - front - sh.m.hp;
    expect(front).toBeGreaterThan(0);
    expect(back).toBeGreaterThan(front * 3);
    void MAP;
  });

  it('weapon cards: Thương Xuyên Thấu hits a whole line, Đạn Nảy hops to a second monster', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players); // (these start down in the courtyard, not on the keep roof)
    let t = run(game, players, 0, CASTLE.prepSeconds + 20);
    const p = players[0]!;
    const alive = () => match.castle!.monsters.filter((m) => m.state !== 'DIE');
    // Line two monsters up in front of the player (+z), 1.5 m and 3.5 m away.
    const [m1, m2] = alive() as [typeof match.castle extends undefined ? never : NonNullable<typeof match.castle>['monsters'][number], NonNullable<typeof match.castle>['monsters'][number]];
    p.sim.reset(0, -10, 0);
    m1.x = 0; m1.z = -8.5; m2.x = 0; m2.z = -6.5;
    m1.hp = m2.hp = 50;
    p.state.perks = 'PIERCE:3';
    game.handleAttack(p.id, t, 0);
    expect(m1.hp).toBeLessThan(50);
    expect(m2.hp).toBeLessThan(50); // fists alone would only reach 2.2 m
    // Đạn Nảy: a gun shot at m1 also hits m2.
    t += 1;
    p.state.weapon = 'GUN';
    p.state.perks = 'BOUNCE:1';
    m1.x = 3; m1.z = -10; m2.x = 3; m2.z = -7;
    m1.hp = m2.hp = 50;
    game.handleAttack(p.id, t, Math.PI / 2);
    expect(m1.hp).toBeLessThan(50);
    expect(m2.hp).toBeLessThan(50);
  });

  it('standing at a damaged gate with no monsters around repairs it', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MAP, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    match.castle!.gates[0] = 50;
    const g = sidePoint(0, MAP.wallIn - 0.8, 0);
    players[0]!.sim.reset(g.x, g.z, 0);
    run(game, players, 0, 2);
    expect(match.castle!.gates[0]).toBeGreaterThan(60);
    expect(match.castle!.gates[1]).toBe(match.castle!.gateMax);
  });

  it('wall catapult: standing at it, a click lobs a boulder that blasts the crowd where it lands', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, ENGINE, WALL_TOP, enginePoint, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    let t = run(game, players, 0, CASTLE.prepSeconds + 12);
    const p = players[0]!;
    const e = enginePoint(0);
    p.sim.reset(e.x, e.z, Math.PI);
    p.sim.state.y = WALL_TOP;
    expect(game.engineAt(p)).toBe(0);
    // Put a monster 20 m out on the north side and aim down at it.
    const m = match.castle!.monsters.find((mm) => mm.state !== 'DIE' && mm.y < 0.5)!; // a walker (wasps fly)
    const at = sidePoint(0, 30, -4);
    m.x = at.x;
    m.z = at.z;
    m.hp = m.maxHp = 100;
    const dist = Math.hypot(m.x - e.x, m.z - e.z);
    const pitch = -Math.atan2(WALL_TOP + 1.5, dist);
    game.handleAttack(p.id, t, Math.atan2(m.x - e.x, m.z - e.z), pitch);
    // Keep the monster still while the boulder flies.
    for (let i = 0; i < Math.ceil((dist / ENGINE.speed + 0.2) * 60); i++) {
      m.x = at.x;
      m.z = at.z;
      p.sim.state.y = WALL_TOP;
      t = run(game, players, t, 1 / 60);
    }
    expect(m.hp).toBeLessThan(100);
    // Reloading.
    const before = m.hp;
    game.handleAttack(p.id, t + 0.5, 0, pitch);
    expect(m.hp).toBe(before);
  });

  it('shop: every weapon is for sale (pricier ones cost more), potions heal, selling refunds half', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { weaponPrice, SHOP_WEAPONS, shopOffers } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.gold = 500;
    expect(shopOffers().map((o) => o.weapon)).toEqual([...SHOP_WEAPONS]);
    expect(weaponPrice('LASER', 0)).toBeGreaterThan(weaponPrice('SWORD', 0));
    const laser = SHOP_WEAPONS.indexOf('LASER');
    game.handleBuy(p.id, `W${laser}`); // during the opening break
    expect(p.state.weapon).toBe('LASER');
    expect(p.state.gold).toBe(500 - weaponPrice('LASER', 0));
    expect(shopOffers()[laser]?.weapon).toBe('LASER'); // never sold out
    expect(p.state.bag).toBe('LASER:0');
    p.state.hp = 30;
    game.handleBuy(p.id, 'POTION');
    expect(p.state.hp).toBe(80);
    const gold = p.state.gold;
    game.handleBuy(p.id, 'SELL');
    expect(p.state.weapon).toBe('');
    expect(p.state.gold).toBe(gold + Math.floor(weaponPrice('LASER', 0) / 2));
  });

  it('full bag: a new weapon waits until the player picks one to drop (or says no)', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { weaponPrice } = await import('@sp/shared');
    const { WeaponPickup } = await import('@sp/shared/schema');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.bag = 'GUN:0,SWORD:0,AXE:0,BOW:0';
    p.state.weapon = 'GUN';
    p.state.gold = 500;
    const laser = (await import('@sp/shared')).SHOP_WEAPONS.indexOf('LASER');
    // Shop: nothing is paid or taken until the drop is confirmed.
    game.handleBuy(p.id, `W${laser}`);
    expect(p.state.pendingWeapon).toBe(`LASER:0:S${laser}`);
    expect(p.state.gold).toBe(500);
    expect(p.state.bag).toBe('GUN:0,SWORD:0,AXE:0,BOW:0');
    game.handleBuy(p.id, 'DX');
    expect(p.state.pendingWeapon).toBe('');
    expect(p.state.bag).toBe('GUN:0,SWORD:0,AXE:0,BOW:0');
    game.handleBuy(p.id, `W${laser}`);
    game.handleBuy(p.id, 'D2');
    expect(p.state.bag).toBe('GUN:0,SWORD:0,LASER:0,BOW:0');
    expect(p.state.weapon).toBe('LASER');
    // The dropped weapon is sold (half price).
    expect(p.state.gold).toBe(500 - weaponPrice('LASER', 0) + Math.floor(weaponPrice('AXE', 0) / 2));
    // Pickup: stays on the ground while asking; "no" leaves it there and doesn't ask again.
    const pk = new WeaponPickup();
    pk.id = 950;
    pk.weapon = 'CROSSBOW';
    pk.tier = 1;
    pk.x = 0;
    pk.z = 8;
    match.castle!.pickups.push(pk);
    p.sim.reset(0, 8, 0);
    let t = run(game, players, 0, 0.1);
    expect(p.state.pendingWeapon).toBe('CROSSBOW:1:P950');
    expect(match.castle!.pickups.some((x) => x.id === 950)).toBe(true);
    game.handleBuy(p.id, 'DX');
    t = run(game, players, t, 2);
    expect(p.state.pendingWeapon).toBe('');
    expect(match.castle!.pickups.some((x) => x.id === 950)).toBe(true);
    expect(p.state.bag).not.toContain('CROSSBOW');
    // A new pickup, confirmed: replaces the chosen slot and leaves the ground.
    pk.id = 951;
    t = run(game, players, t, 2);
    expect(p.state.pendingWeapon).toBe('CROSSBOW:1:P951');
    game.handleBuy(p.id, 'D0');
    expect(p.state.bag).toBe('CROSSBOW:1,SWORD:0,LASER:0,BOW:0');
    expect(match.castle!.pickups.some((x) => x.id === 951)).toBe(false);
  });

  it('Thức Tỉnh: two maxed lines unlock a class card; awakening sets the class and its R skill cools down', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { classesReady, CLASSES, CLASS_IDS } = await import('@sp/shared');
    expect(CLASS_IDS.length).toBe(16);
    expect(classesReady({ HASTE: 3, TORNADO: 3 }, 1, 3)).toEqual(['WINDBLADE']);
    expect(classesReady({ HASTE: 3, TORNADO: 2 }, 1, 3)).toEqual([]);
    expect(classesReady({ HASTE: 3 }, 3, 3)).toEqual(['ELEM_BLADE']); // element level 3 is enough
    expect(classesReady({ HASTE: 3 }, 2, 3)).toEqual([]);
    expect(classesReady({ FORGE: 2, POWER: 3 }, 1, 3)).toContain('BLACKSMITH');
    // Elemental classes ask for a gem in a weapon of the bag instead of the old element cards.
    expect(classesReady({ CRIT: 3 }, 1, 3, ['ICE'])).toContain('FROST_ASSASSIN');
    expect(classesReady({ CRIT: 3 }, 1, 3, [])).not.toContain('FROST_ASSASSIN');
    expect(classesReady({}, 1, 3, ['ICE', 'FIRE'])).toContain('FROSTFIRE');
    expect(classesReady({ POWER: 3 }, 1, 3, ['VOLT'])).toContain('THUNDER_GOD');
    // Card-pick preview: which classes a card leads to, progress as it would be after taking it.
    const { classPaths } = await import('@sp/shared');
    const CLASSES_NEEDING_VAMP = Object.values(CLASSES).filter((c) => (c.needs as readonly string[]).includes('VAMP')).map((c) => c.id as string);
    const crit = classPaths('CRIT', { CRIT: 2 }, 1, 3, ['ICE']);
    expect(crit[0]!.id).toBe('FROST_ASSASSIN'); // closest: this pick completes it
    expect(crit[0]!.left).toBe(0);
    expect(crit.map((c) => c.id)).toEqual(expect.arrayContaining(['SHADOW_BLADE', 'DEADEYE']));
    expect(classPaths('VAMP', {}, 1, 3).every((c) => CLASSES_NEEDING_VAMP.includes(c.id))).toBe(true);
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.classOffer = 'WINDBLADE';
    game.handlePick(p.id, 'SPEAR_GOD'); // not the one on offer
    expect(p.state.heroClass).toBe('');
    game.handlePick(p.id, 'WINDBLADE');
    expect(p.state.heroClass).toBe('WINDBLADE');
    expect(p.state.classOffer).toBe('');
    game.handleSkill(p.id, 1, 0, 0);
    expect(p.state.skillReady).toBeCloseTo(1 + CLASSES.WINDBLADE.skill.cooldown);
    const ready = p.state.skillReady;
    game.handleSkill(p.id, 2, 0, 0); // still cooling down
    expect(p.state.skillReady).toBe(ready);
  });

  it('Thức Tỉnh: every class skill (R) works against monsters', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, CLASS_IDS } = await import('@sp/shared');
    const buffs = new Set(['BLOOD_FIEND', 'SHADOW_BLADE', 'BLACKSMITH']);
    for (const cls of CLASS_IDS) {
      const { ctx, players, match } = makeContext(1);
      const game = new Castle();
      game.initialize(ctx);
      let t = run(game, players, 0, CASTLE.prepSeconds + 12);
      const p = players[0]!;
      p.state.heroClass = cls;
      p.state.element = 'FIRE';
      p.state.elementLevel = 5;
      p.state.weapon = 'SWORD';
      p.state.weaponTier = 1;
      p.sim.reset(30, 22, 0);
      const mons = match.castle!.monsters.filter((m) => m.state !== 'DIE' && m.y < 2).slice(0, 6);
      expect(mons.length, cls).toBeGreaterThan(0);
      mons.forEach((m, i) => {
        m.x = 30 + (i % 3) - 1;
        m.z = (cls === 'FROSTFIRE' ? 25.2 : 29) + Math.floor(i / 3) * 1.5; // the orbs circle 3 m out
      });
      const before = mons.reduce((a, m) => a + m.hp, 0);
      game.handleSkill(p.id, t, 0, -0.15);
      expect(p.state.skillReady, cls).toBeGreaterThan(t);
      if (buffs.has(cls)) {
        if (cls !== 'BLACKSMITH') expect(p.state.skillUntil, cls).toBeGreaterThan(t);
        continue;
      }
      t = run(game, players, t, 4.5);
      const after = mons.reduce((a, m) => a + Math.max(0, m.hp), 0);
      expect(after, cls).toBeLessThan(before);
    }
  });

  it('Thức Tỉnh passives: element blades fly out, Huyết Ma hits harder when hurt, Thần Xạ crits more', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    let t = run(game, players, 0, CASTLE.prepSeconds + 12);
    const p = players[0]!;
    p.state.heroClass = 'ELEM_BLADE';
    p.state.element = 'FIRE';
    p.state.weapon = 'SWORD';
    p.sim.reset(30, 22, 0);
    const m = match.castle!.monsters.find((x) => x.state !== 'DIE' && x.y < 2)!;
    m.x = 30;
    m.z = 28; // out of sword reach, in the blade's path
    const hp = m.hp;
    game.handleAttack(p.id, t, 0, 0);
    t = run(game, players, t, 0.6);
    expect(m.hp).toBeLessThan(hp);
    // Huyết Ma: the same hit is stronger at low health; Thần Xạ: extra crit chance.
    const classes = (game as unknown as { classes: { damageMul(p: unknown, t: number): number; critBonus(p: unknown): number } }).classes;
    p.state.heroClass = 'BLOOD_FIEND';
    p.state.hp = 100;
    const full = classes.damageMul(p, t);
    p.state.hp = 20;
    expect(classes.damageMul(p, t)).toBeGreaterThan(full * 1.5);
    p.state.heroClass = 'DEADEYE';
    expect(classes.critBonus(p)).toBeGreaterThan(0);
  });

  it('Cự Nhân: boss order, nape hits deal x5, it slams players on the wall, the hook climbs its back', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { bossFor, COLOSSUS, MAP, WALL_TOP, sidePoint } = await import('@sp/shared');
    expect(bossFor(3, 10)).toBe('COLOSSUS');
    expect(bossFor(10, 10)).toBe('THIEN_DE');
    expect([3, 6, 9, 10].map((w) => bossFor(w, 10))).toEqual(['COLOSSUS', 'MINOTAUR', 'DRAGON', 'THIEN_DE']);
    // Shuffled per match: every mid boss still comes, in some order.
    const { shuffleBosses, MID_BOSSES, createRng } = await import('@sp/shared');
    expect([...shuffleBosses(createRng(5))].sort()).toEqual([...MID_BOSSES].sort());
    const { ctx, players } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    type Brain = { m: { x: number; z: number; y: number; yaw: number; hp: number; maxHp: number; state: string } };
    const g = game as unknown as {
      spawn(kind: string, t: number, hpMul: number, side: number, at?: { x: number; z: number }): Brain;
      damage(b: Brain, n: number, by: unknown, t: number, o: { weapon?: boolean }): void;
    };
    const [a, b] = players as [typeof players[0], typeof players[0]];
    // Standing outside the north wall, facing the castle (+z), its back to the north.
    const spot = sidePoint(0, MAP.wallOut + 2.4, 0);
    const giant = g.spawn('COLOSSUS', 1, 1, 0, spot);
    giant.m.yaw = Math.atan2(-spot.x, -spot.z);
    a.state.weapon = 'SWORD';
    a.sim.reset(spot.x + 3, spot.z, 0);
    let hp = giant.m.hp;
    g.damage(giant, 10, a, 1, { weapon: true });
    expect(hp - giant.m.hp).toBeCloseTo(10);
    // Right at the nape: x5.
    const back = { x: giant.m.x - Math.sin(giant.m.yaw) * 1.2, z: giant.m.z - Math.cos(giant.m.yaw) * 1.2 };
    a.sim.reset(back.x, back.z, 0);
    a.sim.state.y = COLOSSUS.height * COLOSSUS.napeUp - 1;
    hp = giant.m.hp;
    g.damage(giant, 10, a, 1, { weapon: true });
    expect(hp - giant.m.hp).toBeCloseTo(10 * COLOSSUS.napeMul);
    // b on the wall walkway in reach: a telegraphed slam lands on them.
    const wall = sidePoint(0, (MAP.wallIn + MAP.wallOut) / 2, 1);
    a.sim.reset(-30, -30, 0);
    b.sim.reset(wall.x, wall.z, 0);
    b.sim.state.y = WALL_TOP;
    const hpB = b.state.hp;
    let t = run(game, players, 1, COLOSSUS.slamEvery + COLOSSUS.slamWind + 0.5);
    expect(b.state.hp).toBeLessThan(hpB);
    // Hook: aim at its body from the ground → pulled up to its back.
    b.sim.reset(spot.x, spot.z + 10, Math.PI);
    b.sim.state.y = 0;
    b.state.stunUntil = 0; // (the slam stunned them)
    const by = b.sim.state;
    const dist = Math.hypot(giant.m.x - by.x, giant.m.z - by.z);
    game.handleHook(b.id, t, Math.atan2(giant.m.x - by.x, giant.m.z - by.z), Math.atan2(4 - 1.2, dist));
    expect(b.state.hookUntil).toBeGreaterThan(t);
    expect(b.state.hookY).toBeGreaterThan(3); // up at its back, under the head
  });

  it('Hỏa Long: bigger and fiercer — rains telegraphed fireballs while flying', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { DRAGON, MONSTERS } = await import('@sp/shared');
    expect(MONSTERS.DRAGON.radius).toBeGreaterThan(3);
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as { spawn(kind: string, t: number, hpMul: number, side: number, at?: { x: number; z: number }): unknown; fireballs: unknown[] };
    g.spawn('DRAGON', 1, 1, 0, { x: 0, z: -25 });
    const p = players[0]!;
    p.sim.reset(0, -18, 0);
    let fired = 0;
    let t = 1;
    for (let i = 0; i < 6; i++) {
      t = run(game, players, t, 0.5);
      fired = Math.max(fired, g.fireballs.length);
    }
    expect(fired).toBeGreaterThan(0);
    expect(DRAGON.fireballDamage).toBeGreaterThan(0);
  });

  it('shop extras: card pick, element stone, reroll, fortify, turret, shield, rage, medic', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { SHOP_EXTRAS, CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    const [p, q] = players as [typeof players[0], typeof players[0]];
    p.state.gold = 1000;
    const gold = () => p.state.gold;
    let g0 = gold();
    game.handleBuy(p.id, 'CARD');
    expect(p.state.perkOffer.split(',').length).toBe(3);
    expect(gold()).toBe(g0 - SHOP_EXTRAS.CARD.price);
    g0 = gold();
    game.handleBuy(p.id, 'CARD'); // a pick is already waiting: not sold
    expect(gold()).toBe(g0);
    p.state.element = 'FIRE';
    p.state.elementLevel = 2;
    game.handleBuy(p.id, 'ESTONE');
    expect(p.state.elementLevel).toBe(3);
    const gateMax = match.castle!.gateMax;
    game.handleBuy(p.id, 'FORTIFY');
    expect(match.castle!.gateMax).toBe(gateMax + SHOP_EXTRAS.FORTIFY.amount);
    expect(match.castle!.gates[0]).toBe(gateMax + SHOP_EXTRAS.FORTIFY.amount);
    game.handleBuy(p.id, 'SHIELD');
    expect(p.state.shield).toBe(SHOP_EXTRAS.SHIELD.amount);
    const hurt = (game as unknown as { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void }).hurt.bind(game);
    hurt(p, 30, 0, 0, 1, 0, 0);
    expect(p.state.hp).toBe(100);
    expect(p.state.shield).toBe(SHOP_EXTRAS.SHIELD.amount - 30);
    hurt(p, 30, 0, 0, 2, 0, 0);
    expect(p.state.shield).toBe(0);
    expect(p.state.hp).toBe(80);
    game.handleBuy(p.id, 'RAGE');
    expect(p.state.rage).toBe(1);
    hurt(q, 999, 0, 0, 3, 0, 0);
    expect(q.state.downed).toBe(true);
    game.handleBuy(p.id, 'MEDIC');
    expect(q.state.downed).toBe(false);
    expect(p.state.hp).toBe(100);
    // Tháp Pháo shoots monsters in range (the bought card is picked first: the wave waits for it).
    game.handlePick(p.id, p.state.perkOffer.split(',')[0]!);
    let t = run(game, players, 3, CASTLE.prepSeconds + 12);
    const m = match.castle!.monsters.find((x) => x.state !== 'DIE' && x.y < 2)!;
    p.sim.reset(m.x + 3, m.z, 0);
    let shots = 0;
    (ctx as { flash?: (kind: string, owner: string) => null }).flash = (kind, owner) => {
      if (kind === 'SHOT' && owner === '') shots++;
      return null;
    };
    game.handleBuy(p.id, 'TURRET');
    p.sim.reset(-30, -30, 0);
    q.sim.reset(-32, -30, 0);
    t = run(game, players, t, 1.5);
    expect(shots).toBeGreaterThan(0);
  });

  // --- Quái đặc biệt, đợt chủ đề, Thần Thoại / Hồn Khí, Khảm Ngọc --------------------------------

  type Spawner = { spawn(kind: string, t: number, hpMul: number, side: number, at?: { x: number; z: number }): { m: { x: number; z: number; y: number; hp: number; maxHp: number; state: string; kind: string; yaw: number }; ward?: number; inside: boolean } };

  it('wave themes: the waves bring the new monsters, with themed banners; about 30% more monsters', async () => {
    const { castleWave, waveTheme, MONSTER_NAMES } = await import('@sp/shared');
    const seen = new Set<string>();
    for (let w = 1; w <= 30; w++) for (const x of castleWave(w, 2, 30)) seen.add(x.kind);
    for (const k of Object.keys(MONSTER_NAMES)) if (k !== 'SPIDERLING') expect(seen.has(k), k).toBe(true);
    expect(waveTheme(2)?.night).toBe(true); // the wave before each boss is a night
    expect(waveTheme(5)?.night).toBe(true);
    expect(waveTheme(4)?.night).toBeFalsy();
    expect(waveTheme(4)).not.toBeNull();
    expect(waveTheme(3)).toBeNull(); // boss wave
    const total = castleWave(1, 1).reduce((a, x) => a + x.count, 0);
    expect(total).toBeGreaterThanOrEqual(5);
  });

  it('Nhện Độc webs a player (pulled in, stuck) and bursts into spiderlings', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    let t = run(game, players, 0, 0.1);
    const sp = (game as unknown as Spawner).spawn('SPIDER', t, 1, 2, { x: 30, z: 31 });
    t = run(game, players, t, 2);
    expect(p.state.hookUntil).toBeGreaterThan(0);
    expect(p.state.stunUntil).toBeGreaterThan(1);
    (game as unknown as { damage(b: unknown, n: number, by: unknown, t: number): void }).damage(sp, 999, p, t);
    expect(match.castle!.monsters.filter((m) => m.kind === 'SPIDERLING').length).toBe(3);
  });

  it('Hồn Ma is hard to hurt until it shows itself; Pháp Sư heals and wards; Yeti shrugs off frontal hits', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { SPECIALS } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o?: object): void };
    const p = players[0]!;
    p.sim.reset(-30, -30, 0);
    let t = run(game, players, 0, 0.1);
    const ghost = g.spawn('GHOST', t, 10, 0, { x: 30, z: 30 });
    const hp = ghost.m.hp;
    g.damage(ghost, 10, p, t);
    expect(hp - ghost.m.hp).toBeCloseTo(10 * SPECIALS.ghostHiddenMul, 5);
    // Pháp Sư next to a hurt skeleton.
    const sk = g.spawn('SKELETON', t, 3, 2, { x: 20, z: 40 });
    sk.m.hp = sk.m.maxHp / 2;
    g.spawn('SHAMAN', t, 1, 2, { x: 21, z: 40 });
    t = run(game, players, t, 3);
    expect(sk.m.hp).toBeGreaterThan(sk.m.maxHp / 2);
    expect(sk.ward ?? 0).toBeGreaterThan(0);
    // Yeti: from the front ×0.35.
    const yeti = g.spawn('YETI', t, 1, 2, { x: -20, z: 40 });
    yeti.m.yaw = 0;
    const y0 = yeti.m.hp;
    g.damage(yeti, 10, p, t, { fromX: -20, fromZ: 45 });
    expect(y0 - yeti.m.hp).toBeCloseTo(10 * SPECIALS.yetiFrontMul, 5);
  });

  it('Khổng Lồ Một Mắt and Đầu Lâu Bom hit the gate from afar; Cua Đào Hầm comes up inside', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MAP, MOAT, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(0, 0, 0);
    let t = run(game, players, 0, 0.1);
    const gate0 = match.castle!.gates[2]!;
    const at = sidePoint(2, MAP.wallOut + 14, 0);
    g.spawn('THROWER', t, 1, 2, at);
    const sat = sidePoint(2, MAP.wallOut + 6, 0);
    g.spawn('SKULL', t, 1, 2, sat);
    const mat = sidePoint(2, MOAT.rOut + 3, 0);
    const mole = g.spawn('MOLE', t, 1, 2, mat);
    t = run(game, players, t, 8);
    expect(match.castle!.gates[2]!).toBeLessThan(gate0);
    expect(mole.inside).toBe(true);
    expect(Math.max(Math.abs(mole.m.x), Math.abs(mole.m.z))).toBeLessThan(MAP.wallIn);
  });

  it('Thần Thoại weapons hit twice (ghost twin); Pháp Tướng (top tier + Giáp Vàng) adds a giant strike and soaks hits; gems', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ECHO, AVATAR, GEM_PRICE, parseShop } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'SWORD';
    p.state.bag = 'SWORD:4';
    p.state.weaponTier = 4;
    let t = run(game, players, 0, 0.1);
    const m = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 23.5 });
    const hp = m.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    const first = hp - m.m.hp;
    expect(first).toBeGreaterThan(0);
    t = run(game, players, t, ECHO.delay + 0.05);
    expect(hp - m.m.hp).toBeGreaterThan(first * 1.3);
    // Pháp Tướng: top tier alone is not enough; with Giáp Vàng the giant's arc reaches 5 m out.
    p.state.weaponTier = 5;
    p.state.bag = 'AXE:5'; // (the sword's Truyền thuyết wave would reach it)
    p.state.weapon = 'AXE';
    const far = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 27 });
    (far as unknown as { stunUntil: number }).stunUntil = t + 99;
    const f0 = far.m.hp;
    t = run(game, players, t, 2);
    game.handleAttack(p.id, t, 0, 0);
    expect(far.m.hp).toBe(f0); // out of the sword's reach, no giant yet
    p.state.kit = '0:3:';
    t = run(game, players, t, 2);
    game.handleAttack(p.id, t, 0, 0);
    expect(far.m.hp).toBeLessThan(f0);
    // …and it soaks part of every hit.
    const hp0 = p.state.hp;
    (game as unknown as { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void }).hurt(p, 20, 30, 18, t + 5, 0, 0);
    expect(hp0 - p.state.hp).toBe(Math.round(20 * 0.8 * (1 - AVATAR.reduce)));
    // Khảm Ngọc: a fire gem in the sword; hits burn.
    p.state.gold = 100;
    game.handleBuy(p.id, 'G_FIRE');
    expect(p.state.gold).toBe(100 - GEM_PRICE);
    expect(parseShop(p.state.bag)[0]?.gem).toBe('FIRE');
    const target = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 23.5 }) as unknown as { burnUntil: number };
    t = run(game, players, t, 1);
    game.handleAttack(p.id, t, 0, 0);
    expect(target.burnUntil).toBeGreaterThan(t);
  });

  it('themes are shuffled per match (first two fixed); Đêm Sói: the alpha howls, its death scatters the pack; Đêm Xác Sống: skeletons get back up once', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { shuffleThemes, createRng, FIXED_THEMES, WAVE_THEMES, WOLF_PACK } = await import('@sp/shared');
    const a = shuffleThemes(createRng(1));
    const b = shuffleThemes(createRng(2));
    expect(a.slice(0, FIXED_THEMES)).toEqual([0, 1]);
    expect([...a].sort((x, y) => x - y)).toEqual(WAVE_THEMES.map((_, i) => i));
    expect(a.join()).not.toBe(b.join());
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o?: object): void; undeadWave: boolean };
    const p = players[0]!;
    p.sim.reset(-30, -30, 0);
    let t = run(game, players, 0, 0.1);
    const alpha = g.spawn('WOLF_ALPHA', t, 1, 2, { x: 30, z: 30 });
    const wolf = g.spawn('WOLF', t, 1, 2, { x: 31, z: 30 }) as unknown as { sp?: { howl?: number }; fearUntil?: number };
    t = run(game, players, t, 2.2);
    expect(wolf.sp?.howl ?? 0).toBeGreaterThan(t);
    g.damage(alpha, 9999, p, t);
    expect(wolf.fearUntil ?? 0).toBeGreaterThan(t + WOLF_PACK.fleeSeconds - 0.1);
    // Xác sống.
    g.undeadWave = true;
    const sk = g.spawn('SKELETON', t, 1, 1, { x: 40, z: 0 });
    g.damage(sk, 9999, p, t);
    expect(sk.m.state).not.toBe('DIE');
    expect(sk.m.hp).toBeGreaterThan(0);
    g.damage(sk, 9999, p, t);
    expect(sk.m.state).toBe('DIE');
  });

  it('Địa hình: three terrains on random sides; walkers wind through the maze; the winch raises the drawbridge', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { parseTerrain, shuffleTerrain, createRng, sidePoint, sideFrame, inMoat, winchPoint, MOAT, WINCH, mazeBoxes } = await import('@sp/shared');
    const a = parseTerrain(shuffleTerrain(createRng(3)));
    expect([...a].sort()).toEqual(['', 'DRAWBRIDGE', 'MAZE', 'PARKOUR']);
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const terrain = parseTerrain(match.castle!.terrain);
    const maze = terrain.indexOf('MAZE');
    const bridge = terrain.indexOf('DRAWBRIDGE');
    const p = players[0]!;
    p.sim.reset(0, 0, 0);
    let t = run(game, players, 0, 0.1);
    // A slime from the maze side's lair gets through without walking through the hedges.
    const sl = (game as unknown as Spawner).spawn('SLIME', t, 50, maze, sidePoint(maze, 42.6, 0));
    const hedges = mazeBoxes(maze);
    let clipped = false;
    for (let i = 0; i < 60 * 80; i++) {
      t = run(game, players, t, 1 / 60);
      if (hedges.some((h) => sl.m.x > h.minX + 0.05 && sl.m.x < h.maxX - 0.05 && sl.m.z > h.minZ + 0.05 && sl.m.z < h.maxZ - 0.05)) clipped = true;
      if (sideFrame(maze, sl.m.x, sl.m.z).r < 32) break;
    }
    expect(clipped).toBe(false);
    expect(sideFrame(maze, sl.m.x, sl.m.z).r).toBeLessThan(32);
    // Winch: stand there and the bridge lane turns to water.
    const lane = sidePoint(bridge, (MOAT.rIn + MOAT.rOut) / 2, 0);
    const w = winchPoint(bridge);
    expect(inMoat(lane.x, lane.z, [0, 0, 0, 0])).toBe(false);
    p.sim.reset(w.x, w.z, 0);
    t = run(game, players, t, WINCH.pull + 0.3);
    expect(match.castle!.bridges[bridge]).toBe('1');
    p.sim.reset(0, 0, 0);
    t = run(game, players, t, WINCH.upSeconds + 0.5);
    expect(match.castle!.bridges[bridge]).toBe('0');
  });

  it('Găng Nguyên Tố: one orb per tier more, bigger blasts; from Truyền thuyết the element adds its special', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'GAUNTLET';
    p.state.bag = 'GAUNTLET:0';
    p.state.weaponTier = 0;
    p.state.element = 'FIRE';
    let orbs = 0;
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      if (kind === 'EORB') orbs++;
      return null;
    };
    let t = run(game, players, 0, 0.1);
    const m = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 30 });
    const hp = m.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    expect(orbs).toBe(1);
    expect(m.m.hp).toBeLessThan(hp);
    // Huyền thoại: 3 orbs.
    p.state.weaponTier = 2;
    p.state.bag = 'GAUNTLET:2';
    orbs = 0;
    t = run(game, players, t, 1.5);
    game.handleAttack(p.id, t, 0, 0);
    expect(orbs).toBe(3);
    // Truyền thuyết and up: one giant orb that leaves a sphere hurting whatever stays inside.
    p.state.weaponTier = 3;
    p.state.bag = 'GAUNTLET:3';
    orbs = 0;
    t = run(game, players, t, 1.5);
    m.m.x = 30;
    m.m.z = 30;
    (m as unknown as { stunUntil: number }).stunUntil = t + 99;
    game.handleAttack(p.id, t, 0, 0);
    expect(orbs).toBe(1);
    const afterBurst = m.m.hp;
    t = run(game, players, t, 1.5);
    expect(m.m.hp).toBeLessThan(afterBurst); // the sphere keeps hurting
    void match;
  });

  it('Phi Kiếm, Phiên Thiên Ấn, Phi Tiêu Phân Ảnh hit; swords cycle the fan, the seal lands later, the star splits', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { SEAL_FX } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    const kinds: Array<[string, number]> = [];
    (ctx as { flash?: (kind: string, o: string, x: number, z: number, x2?: number, z2?: number, y1?: number) => null }).flash = (kind, _o, _x, _z, _x2, _z2, y1) => {
      kinds.push([kind, y1 ?? 0]);
      return null;
    };
    let t = run(game, players, 0, 0.1);
    const use = (w: string, tier: number) => {
      p.state.weapon = w;
      p.state.weaponTier = tier;
      p.state.bag = `${w}:${tier}`;
    };
    // Phi Kiếm: each attack throws the next sword (index 0, 1, 2…).
    use('FLYSWORD', 0);
    const a = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 30 });
    const h0 = a.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    t = run(game, players, t, 1);
    game.handleAttack(p.id, t, 0, 0);
    expect(a.m.hp).toBeLessThan(h0);
    expect(kinds.filter(([k]) => k === 'FLYSWORD').map(([, i]) => i)).toEqual([0, 1]);
    // Phiên Thiên Ấn: nothing until it lands.
    use('SEAL', 0);
    t = run(game, players, t, 1);
    a.m.x = 30;
    a.m.z = 30;
    (a as unknown as { stunUntil: number }).stunUntil = t + 99; // hold still under the seal
    const h1 = a.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    expect(a.m.hp).toBe(h1);
    t = run(game, players, t, SEAL_FX.fall + 0.1);
    expect(a.m.hp).toBeLessThan(h1);
    // Phi Tiêu: misses straight ahead (nothing there) but the split stars hit monsters off to the side.
    use('SHURIKEN', 1);
    t = run(game, players, t, 2);
    a.m.x = 34;
    a.m.z = 34;
    const h2 = a.m.hp;
    kinds.length = 0;
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds.filter(([k]) => k === 'SHURI2').length).toBeGreaterThan(1);
    // The stars take time to fly (the hit lands when they get there).
    expect(a.m.hp).toBe(h2);
    t = run(game, players, t, 1.2);
    expect(a.m.hp).toBeLessThan(h2);
  });

  it('giants from the sky land later: Vạn Kiếm Quy Tông (Phi Kiếm Truyền thuyết) and Tử môn (Bát Môn gate 8)', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { FLYSWORD_FX, GATES_FX, ULT_TIER } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { gates: Map<string, { level: number; hits: number; last: number }> };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    let t = run(game, players, 0, 0.1);
    p.state.weapon = 'FLYSWORD';
    p.state.weaponTier = ULT_TIER;
    p.state.bag = `FLYSWORD:${ULT_TIER}`;
    // Right where the giant sword lands.
    const a = g.spawn('YETI', t, 500, 2, { x: 30, z: 22 + FLYSWORD_FX.mergeReach });
    (a as unknown as { stunUntil: number }).stunUntil = t + 99;
    const h0 = a.m.hp;
    // Kiếm Trận: only every mergeEvery-th throw becomes the giant sword.
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds).not.toContain('SKY_SWORD');
    t = run(game, players, t, 1);
    (game as unknown as { swordCount: Map<string, number> }).swordCount.set(p.id, FLYSWORD_FX.mergeEvery - 1);
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds).toContain('SKY_SWORD');
    const h1 = a.m.hp; // the thrown swords may hit it
    t = run(game, players, t, FLYSWORD_FX.mergeFall - 0.2);
    expect(a.m.hp).toBe(h1);
    t = run(game, players, t, 0.4);
    expect(a.m.hp).toBeLessThan(Math.min(h0, h1));
    // Tử môn: the giant fist hurts when it lands, not when you punch.
    p.state.weapon = 'BATMON';
    p.state.weaponTier = 0;
    p.state.bag = 'BATMON:0';
    t = run(game, players, t, 1);
    a.m.x = 30;
    a.m.z = 24.5;
    g.gates.set(p.id, { level: GATES_FX.max, hits: 0, last: t });
    // Every tuEvery-th punch at Tử môn drops the sky fist: this is the one.
    (game as unknown as { legendCount: Map<string, number> }).legendCount.set(`${p.id}:tu`, GATES_FX.tuEvery - 1);
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds).toContain('QUYEN');
    const h2 = a.m.hp; // after the ordinary punch itself
    t = run(game, players, t, GATES_FX.finalFall - 0.3);
    expect(a.m.hp).toBe(h2);
    t = run(game, players, t, 0.5);
    expect(a.m.hp).toBeLessThan(h2);
    expect(g.gates.get(p.id)!.level).toBe(GATES_FX.max); // Tử môn does not close by itself
  });

  it('Phi Tiêu Phân Ảnh ninja kit: Bạo Phù on the 3rd mark, Phong Ma out and back, Ảnh Phân Thân, Vạn Ảnh', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { SHURIKEN_FX } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    const kinds: string[] = [];
    const spawned: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    const spawnEffect = ctx.spawnEffect?.bind(ctx);
    (ctx as { spawnEffect?: unknown }).spawnEffect = (kind: string, ...rest: unknown[]) => {
      spawned.push(kind);
      return (spawnEffect as unknown as ((...a: unknown[]) => unknown) | undefined)?.(kind, ...rest) ?? { x: 0, z: 0, y: 0, y1: 0, yaw: 0, until: 99 };
    };
    let t = run(game, players, 0, 0.1);
    const use = (tier: number) => {
      p.state.weapon = 'SHURIKEN';
      p.state.weaponTier = tier;
      p.state.bag = `SHURIKEN:${tier}`;
    };
    // A tough target right in front (the first star hits it; splits never happen).
    use(1);
    const a = g.spawn('SKELETON', t, 900, 2, { x: 30, z: 25 });
    (a as unknown as { stunUntil: number }).stunUntil = 1e9;
    for (let k = 0; k < SHURIKEN_FX.marks; k++) {
      t = run(game, players, t, 0.9);
      a.m.x = 30;
      a.m.z = 25;
      game.handleAttack(p.id, t, 0, 0);
    }
    t = run(game, players, t, 0.9);
    expect(kinds.filter((k) => k === 'SHURI_BURST').length).toBe(1);
    // Truyền thuyết: the 5th throw sends Phong Ma, which comes back.
    use(3);
    kinds.length = 0;
    const throws = SHURIKEN_FX.fumaEvery - (SHURIKEN_FX.marks % SHURIKEN_FX.fumaEvery);
    for (let k = 0; k < throws; k++) {
      t = run(game, players, t, 0.9);
      game.handleAttack(p.id, t, 0, 0);
    }
    expect(kinds).toContain('FUMA');
    const hBack = a.m.hp;
    t = run(game, players, t, (SHURIKEN_FX.fumaRange / SHURIKEN_FX.fumaSpeed) * 2.5);
    expect(a.m.hp).toBeLessThan(hBack);
    // Pháp Tướng: Vạn Ảnh instead of Phong Ma; Thần Thoại+: shadow ninjas.
    use(5);
    kinds.length = 0;
    for (let k = 0; k < SHURIKEN_FX.cloneEvery * 2; k++) {
      t = run(game, players, t, 0.9);
      a.m.x = 30;
      a.m.z = 25;
      game.handleAttack(p.id, t, 0, 0);
    }
    t = run(game, players, t, 1);
    expect(kinds).toContain('SHURI_RAIN');
    expect(kinds).not.toContain('FUMA');
    expect(spawned).toContain('SHADOW');
  });

  it('Bát Môn Độn Giáp: punches open the gates (faster, giant fists from the 4th); Tử môn (the 8th) holds while you punch and drops the sky fist now and then; it lets go after a rest', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { GATES_FX } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { gates: Map<string, { level: number }> };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'BATMON';
    p.state.bag = 'BATMON:0';
    let fists = 0;
    (ctx as { flash?: (kind: string, o: string, x: number, z: number, x2?: number, z2?: number, y1?: number) => null }).flash = (kind, _o, _x, _z, _x2, _z2, y1) => {
      if (kind === 'QUYEN' && (y1 ?? 0) >= GATES_FX.fistAt) fists++;
      return null;
    };
    let t = run(game, players, 0, 0.1);
    const m = g.spawn('YETI', t, 200, 2, { x: 30, z: 23.8 });
    (m as unknown as { stunUntil: number }).stunUntil = t + 999;
    let maxGate = 0;
    for (let i = 0; i < 40; i++) {
      game.handleAttack(p.id, t, 0, 0);
      maxGate = Math.max(maxGate, g.gates.get(p.id)?.level ?? 0);
      t = run(game, players, t, 0.55);
    }
    expect(maxGate).toBe(GATES_FX.max);
    expect(fists).toBeGreaterThan(0);
    expect(g.gates.get(p.id)!.level).toBe(GATES_FX.max); // Tử môn stays while you keep punching
    // Stop punching: nothing changes for a while…
    t = run(game, players, t, GATES_FX.tuHold - 1);
    expect(g.gates.get(p.id)!.level).toBe(GATES_FX.max);
    // …then everything goes back to normal.
    t = run(game, players, t, 1.5);
    expect(g.gates.get(p.id)!.level).toBe(0);
  });

  it('Bát Môn from Truyền thuyết keeps 5 gates open always (also after Tử môn); from gate 6 the jumps are huge', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { GATES_FX, ULT_TIER, superJump } = await import('@sp/shared');
    expect(superJump('BATMON', 5)).toBe(1);
    expect(superJump('BATMON', 6)).toBeGreaterThan(2);
    expect(superJump('BATMON', 8)).toBeGreaterThan(superJump('BATMON', 6));
    expect(superJump('SWORD', 8)).toBe(1);
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as { gates: Map<string, { level: number; hits: number; last: number }> };
    const p = players[0]!;
    p.state.weapon = 'BATMON';
    p.state.weaponTier = ULT_TIER;
    let t = run(game, players, 0, 0.5);
    expect(g.gates.get(p.id)!.level).toBe(GATES_FX.legendFloor); // open from the start
    t = run(game, players, t, GATES_FX.decayAfter + 5); // no punching: it rests at the floor
    expect(g.gates.get(p.id)!.level).toBe(GATES_FX.legendFloor);
    g.gates.set(p.id, { level: GATES_FX.max, hits: 0, last: t });
    t = run(game, players, t, GATES_FX.tuHold + 1);
    expect(g.gates.get(p.id)!.level).toBe(GATES_FX.legendFloor); // Tử môn lets go back to the floor, not to 0
    // Below Truyền thuyết there is no floor.
    p.state.weaponTier = 0;
    g.gates.set(p.id, { level: 3, hits: 0, last: t });
    t = run(game, players, t, 3 * (GATES_FX.decayAfter + 1) + 1);
    expect(g.gates.get(p.id)!.level).toBe(0);
  });

  it('Thập Tự Trảm: the X hangs for 2 s and keeps cutting; the Hồn Binh soul grows with kills', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CROSS_SLASH, ULT_TIER, honBinhSoul, HON_BINH_FX } = await import('@sp/shared');
    expect(CROSS_SLASH.hold).toBeGreaterThanOrEqual(2);
    // The soul: small and weak at first, the boss's full size (and stronger) after fullKills kills.
    expect(honBinhSoul(0).size).toBeCloseTo(HON_BINH_FX.sizeMin);
    expect(honBinhSoul(HON_BINH_FX.fullKills).size).toBe(1);
    expect(honBinhSoul(HON_BINH_FX.fullKills).power).toBeGreaterThan(honBinhSoul(0).power);
    expect(honBinhSoul(999).size).toBe(1);
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { legendCount: Map<string, number> };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'KATANA';
    p.state.weaponTier = ULT_TIER;
    p.state.bag = `KATANA:${ULT_TIER}`;
    let t = run(game, players, 0, 0.5);
    const m = g.spawn('YETI', t, 5000, 2, { x: 30, z: 22 + CROSS_SLASH.at });
    (m as unknown as { stunUntil: number }).stunUntil = t + 999;
    g.legendCount.set(`${p.id}:cross`, CROSS_SLASH.every - 1);
    const hp0 = m.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    const first = m.m.hp;
    expect(first).toBeLessThan(hp0);
    t = run(game, players, t, CROSS_SLASH.hold + 0.3);
    expect(m.m.hp).toBeLessThan(first); // the hanging X kept cutting
    const after = m.m.hp;
    t = run(game, players, t, 1.5);
    expect(m.m.hp).toBe(after); // …and is gone now
  });

  it('Vạn Tượng Thần Thủ (Truyền thuyết): when every orb of the ring is thrown they become a Thái Cực millstone that traps, crushes and holds', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ULT_TIER, TAIJI_MILL, orbRingSize } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'GAUNTLET';
    p.state.weaponTier = ULT_TIER;
    p.state.bag = `GAUNTLET:${ULT_TIER}`;
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    let t = run(game, players, 0, 0.5);
    const m = g.spawn('YETI', t, 50000, 2, { x: 30, z: 30 });
    (m as unknown as { stunUntil: number }).stunUntil = t + 999;
    const ring = orbRingSize(ULT_TIER);
    for (let i = 0; i < ring - 1; i++) {
      game.handleAttack(p.id, t, 0, 0);
      t = run(game, players, t, 1.5);
    }
    expect(kinds).not.toContain('TAIJI_MILL'); // some orbs are still on the ring
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds).toContain('TAIJI_MILL'); // the last one: they all fly up
    const cx = 30;
    const cz = m.m.z; // (the millstone is where the last orb burst: on the monster)
    t = run(game, players, t, 0.2);
    // While it falls the monster cannot leave the circle.
    m.m.x = cx + 20;
    t = run(game, players, t, 0.1);
    expect(Math.hypot(m.m.x - cx, m.m.z - cz)).toBeLessThanOrEqual(TAIJI_MILL.radius + 0.01);
    const hp = m.m.hp;
    t = run(game, players, t, TAIJI_MILL.fall - 0.3 + 0.05); // (0.3 s have passed since it began): just landed
    expect(kinds).toContain('TAIJI_LAND');
    expect(m.m.hp).toBeLessThan(hp); // crushed
    expect((m as unknown as { lift?: unknown }).lift).toBeTruthy(); // floating on the ground
    const after = m.m.hp;
    t = run(game, players, t, TAIJI_MILL.hold + 0.5);
    expect(m.m.hp).toBeLessThan(after); // (it ground it for the half second too)
    expect((m as unknown as { lift?: unknown }).lift).toBeFalsy(); // …then let go
  });

  it('Hồn Binh: the soul walks beside you (an ally) and bites monsters on its own; it goes when you change weapon', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ULT_TIER } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'MACE';
    p.state.weaponTier = ULT_TIER;
    p.state.bag = `MACE:${ULT_TIER}`;
    const kinds: string[] = [];
    (ctx as { spawnEffect?: (kind: string) => unknown }).spawnEffect = (kind) => {
      kinds.push(kind);
      return { x: 0, z: 0, y: 0, y1: 0, y2: 0, x2: 0, z2: 0, yaw: 0, until: 99999 };
    };
    let t = run(game, players, 0, 0.5);
    expect(kinds).toContain('ALLY_SOUL');
    const m = g.spawn('YETI', t, 5000, 2, { x: 30, z: 28 });
    (m as unknown as { stunUntil: number }).stunUntil = t + 999;
    const hp = m.m.hp;
    t = run(game, players, t, 6); // no attack from you
    expect(m.m.hp).toBeLessThan(hp); // the soul walked up and bit it
    // Another weapon: the soul is not respawned for it (only one soul, for the boss weapon).
    const before = kinds.filter((k) => k === 'ALLY_SOUL').length;
    p.state.weapon = 'SWORD';
    p.state.weaponTier = 0;
    run(game, players, t, 2);
    expect(kinds.filter((k) => k === 'ALLY_SOUL').length).toBe(before);
  });

  it('Hồn Binh: hits charge the soul, a full soul does its move; kills make it stronger', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ULT_TIER, HON_BINH_FX, WEAPONS } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'MACE';
    p.state.weaponTier = ULT_TIER;
    p.state.bag = `MACE:${ULT_TIER}`;
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    let t = run(game, players, 0, 0.5);
    const m = g.spawn('YETI', t, 5000, 2, { x: 30, z: 24 });
    (m as unknown as { stunUntil: number }).stunUntil = t + 999;
    const need = Math.ceil(HON_BINH_FX.chargeNeed / WEAPONS.MACE.cooldown);
    let swings = 0;
    while (!kinds.includes('HON_BINH') && swings < need + 6) {
      m.m.z = 24; // (the mace's smash throws it back: put it in reach again)
      game.handleAttack(p.id, t, 0, 0);
      t = run(game, players, t, 1.5);
      swings++;
    }
    expect(kinds).toContain('HON_BINH'); // full: the ghost moves
    expect(swings).toBeGreaterThanOrEqual(need - 1); // …but not after the first hits
  });

  it('Bát Môn (Truyền thuyết): the giant fist follows the aim up at flyers and through very tall bodies', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ULT_TIER } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'BATMON';
    p.state.weaponTier = ULT_TIER;
    p.state.bag = `BATMON:${ULT_TIER}`;
    let t = run(game, players, 0, 0.5);
    const bat = g.spawn('BAT', t, 500, 2, { x: 30, z: 30 });
    bat.m.y = 7;
    (bat as unknown as { stunUntil: number }).stunUntil = t + 999;
    const hp = bat.m.hp;
    game.handleAttack(p.id, t, 0, 0); // level: the line passes far below it
    expect(bat.m.hp).toBe(hp);
    t = run(game, players, t, 1);
    game.handleAttack(p.id, t, 0, Math.atan2(7 - 1, 8)); // aimed up at it
    expect(bat.m.hp).toBeLessThan(hp);
    // A giant: judged on its whole body, so a level punch at its feet counts.
    t = run(game, players, t, 1);
    const giant = g.spawn('THIEN_DE', t, 5000, 2, { x: 30, z: 36 });
    (giant as unknown as { stunUntil: number }).stunUntil = t + 999;
    const gh = giant.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    expect(giant.m.hp).toBeLessThan(gh);
  });

  it('Bát Môn: open gates make you faster and shrug off stuns and knockback; Tự Đánh reaches as far as the giant fist', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { GATES_SPEED, autoReach, fistReach, GATES_FX } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as { gates: Map<string, { level: number; hits: number; last: number }>; gateChanged(p: unknown, t: number): void; hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void };
    const p = players[0]!;
    let t = run(game, players, 0, 0.1);
    g.gates.set(p.id, { level: 4, hits: 0, last: t });
    g.gateChanged(p, t);
    expect(p.state.moveMul).toBeCloseTo(1 + GATES_SPEED * 4);
    g.hurt(p, 1, p.sim.state.x + 1, p.sim.state.z, t, 8, 2);
    expect(p.state.stunUntil ?? 0).toBeLessThanOrEqual(t);
    expect(p.sim.state.vy).not.toBe(5);
    // Gates closed: back to normal speed, stuns land again.
    // Tử môn: faster than every mount, even the best one at its top level.
    const { MOUNTS, MOUNT_MAX_LEVEL, mountSpeed } = await import('@sp/shared');
    g.gates.set(p.id, { level: GATES_FX.max, hits: 0, last: t });
    g.gateChanged(p, t);
    for (const id of Object.keys(MOUNTS)) expect(p.state.moveMul).toBeGreaterThan(mountSpeed(id as keyof typeof MOUNTS, MOUNT_MAX_LEVEL));
    g.gates.set(p.id, { level: 0, hits: 0, last: t });
    g.gateChanged(p, t);
    expect(p.state.moveMul).toBe(1);
    // Every weapon tier runs faster too (no gates needed).
    p.state.weaponTier = 3;
    g.gateChanged(p, t);
    expect(p.state.moveMul).toBeGreaterThan(1.1);
    p.state.weaponTier = 0;
    g.gateChanged(p, t);
    t += 4; // past the spawn shield
    g.hurt(p, 1, p.sim.state.x + 1, p.sim.state.z, t, 0, 2);
    expect(p.state.stunUntil).toBeGreaterThan(t);
    // Every punch throws a line of light: Tự Đánh reaches as far as the light (or the giant fist).
    const { GATES_BEAM } = await import('@sp/shared');
    expect(autoReach('BATMON', 0, 2.8, 0)).toBe(GATES_BEAM.len);
    expect(autoReach('BATMON', 0, 2.8, GATES_FX.fistAt)).toBe(Math.max(fistReach(GATES_FX.fistAt), GATES_BEAM.len + GATES_BEAM.perGate * GATES_FX.fistAt));
    expect(autoReach('SWORD', 3, 3.4)).toBeGreaterThan(autoReach('SWORD', 2, 3.4));
  });

  it('double jump per weapon: guns kick higher (shotgun most), others carry farther; Bát Môn from Truyền thuyết leaps and lands with a shockwave', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { jumpStyle, LEAP_TIER } = await import('@sp/shared');
    expect(jumpStyle('SHOTGUN').vy).toBeGreaterThan(jumpStyle('GUN').vy);
    expect(jumpStyle('GUN').vy).toBeGreaterThan(jumpStyle('').vy);
    expect(jumpStyle('BOW').air).toBeGreaterThan(1);
    expect(jumpStyle('BATMON', 5).air).toBeGreaterThan(jumpStyle('BATMON', 0).air);
    expect(jumpStyle('')).toEqual({ vy: 1, air: 1 });
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { gates: Map<string, { level: number; hits: number; last: number }>; updateLeaps(a: unknown[], t: number): void };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'BATMON';
    const t = run(game, players, 0, 0.1);
    const m = g.spawn('SKELETON', t, 50, 2, { x: 31, z: 22 });
    const hp = m.m.hp;
    p.state.weaponTier = LEAP_TIER; // no gates needed
    p.sim.state.grounded = false;
    p.sim.state.airJumps = 1;
    g.updateLeaps([p], t);
    p.sim.state.grounded = true;
    g.updateLeaps([p], t + 0.5);
    expect(m.m.hp).toBeLessThan(hp);
  });

  it('everyone starts on the keep roof; the Hỏa Long boss wave is a flight of three', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { castleWave, bossFor, DRAGON_FLIGHT, KEEP, KEEP_TOP } = await import('@sp/shared');
    const { ctx, players } = makeContext(4);
    const game = new Castle();
    game.initialize(ctx);
    for (const p of players) {
      expect(p.sim.state.y).toBe(KEEP_TOP);
      expect(Math.abs(p.sim.state.x)).toBeLessThan(KEEP.highHalf);
      expect(Math.abs(p.sim.state.z)).toBeLessThan(KEEP.highHalf);
    }
    // Still standing up there a moment later (on the roof, not falling through).
    run(game, players, 0, 1);
    for (const p of players) expect(p.sim.state.y).toBeCloseTo(KEEP_TOP, 1);
    let dragonWave = 0;
    for (let w = 1; w <= 30 && !dragonWave; w++) if (w % 3 === 0 && bossFor(w, 30) === 'DRAGON') dragonWave = w;
    const boss = castleWave(dragonWave, 4, 30).find((s) => s.kind === 'DRAGON')!;
    expect(boss.count).toBe(DRAGON_FLIGHT);
    // Drawn early (wave 3), one dragon fewer and weaker.
    const early = castleWave(3, 4, 30, undefined, ['DRAGON']).find((x) => x.kind === 'DRAGON')!;
    expect(early.count).toBe(DRAGON_FLIGHT - 1);
    expect(early.hpMul).toBeLessThan(boss.hpMul);
  });

  it('Đêm của Kẻ Sao Chép: golden doubles copy a weapon (same pick everywhere), shooters fire their copied shot', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { WAVE_THEMES, MIMIC, mimicWeapon, WEAPONS } = await import('@sp/shared');
    expect(WAVE_THEMES.some((th) => th.night && th.mix.some(([k]) => k === 'MIMIC'))).toBe(true);
    for (let id = 1; id < 40; id++) {
      expect(MIMIC.melee).toContain(mimicWeapon('MIMIC', id));
      expect(WEAPONS[mimicWeapon('MIMIC_SHOT', id)].ranged).toBe(true);
      expect(mimicWeapon('MIMIC', id)).toBe(mimicWeapon('MIMIC', id));
    }
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    const p = players[0]!;
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as Spawner;
    const { sidePoint } = await import('@sp/shared');
    p.sim.reset(sidePoint(0, 9, 0).x, sidePoint(0, 9, 0).z, 0);
    g.spawn('MIMIC_SHOT', t, 1, 0, sidePoint(0, 9, 9));
    t = run(game, players, t, 4);
    expect(kinds).toContain('MIMIC_SHOT');
  });

  it('Vua Vũ Khí: copies of the weapon in hand strike too — one at level 1 (left), two from level 2', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { KING } = await import('@sp/shared');
    const hitsWith = async (king: number): Promise<{ sides: number[]; dealt: number }> => {
      const { ctx, players } = makeContext(1);
      const game = new Castle();
      game.initialize(ctx);
      groundStart(players);
      const sides: number[] = [];
      (ctx as { flash?: (kind: string, o: string, x: number, z: number, x2?: number, z2?: number, y1?: number, y2?: number) => null }).flash = (kind, _o, _x, _z, _x2, _z2, _y1, y2) => {
        if (kind === 'KING') sides.push(y2 ?? 0);
        return null;
      };
      const p = players[0]!;
      p.sim.reset(30, 22, 0);
      p.state.weapon = 'SWORD';
      p.state.bag = 'SWORD:0';
      p.state.perks = king ? `KING:${king}` : '';
      let t = run(game, players, 0, 0.1);
      const m = (game as unknown as Spawner).spawn('YETI', t, 50, 2, { x: 30, z: 23.6 });
      (m as unknown as { stunUntil: number }).stunUntil = t + 99;
      const hp = m.m.hp;
      game.handleAttack(p.id, t, 0, 0);
      t = run(game, players, t, KING.delay * 3);
      return { sides, dealt: hp - m.m.hp };
    };
    const none = await hitsWith(0);
    const one = await hitsWith(1);
    const two = await hitsWith(2);
    expect(none.sides).toEqual([]);
    expect(one.sides).toEqual([-1]);
    expect(two.sides).toEqual([-1, 1]);
    expect(one.dealt).toBeGreaterThan(none.dealt);
    expect(two.dealt).toBeGreaterThan(one.dealt);
  });

  it('a normal wave comes twice (the second lot once the first is down); boss waves once', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const banners: string[] = [];
    const g = game as unknown as { brains: Array<{ m: { state: string; hp: number } }>; damage(b: unknown, n: number, by: unknown, t: number, o: object): void };
    let t = run(game, players, 0, CASTLE.prepSeconds + 1);
    expect(match.castle!.wave).toBe(1);
    let spawned = 0;
    const seen = new Set<unknown>();
    // Kill everything as it comes, until the break.
    for (let i = 0; i < 4000 && match.castle!.wave === 1 && match.castle!.breakUntil === 0; i++) {
      for (const b of g.brains) {
        if (!seen.has(b)) {
          seen.add(b);
          spawned++;
        }
        if (b.m.state !== 'DIE') g.damage(b, 1e6, players[0], t, {});
      }
      if (match.castle!.banner && !banners.includes(match.castle!.banner)) banners.push(match.castle!.banner);
      t = run(game, players, t, 0.1);
    }
    expect(banners.some((b) => b.includes('LƯỢT 2'))).toBe(true);
    const { castleWave } = await import('@sp/shared');
    const once = castleWave(1, 1).reduce((n, s) => n + s.count, 0);
    expect(spawned).toBeGreaterThanOrEqual(once * 2);
  });

  it('a weapon picked up goes in the bag but the one in hand stays; Bán nhanh sells all but the one in hand', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { GOLD, weaponPrice } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as { offerWeapon(p: unknown, w: string, tier: number, src: string): string };
    const p = players[0]!;
    p.state.weapon = 'SWORD';
    p.state.weaponTier = 1;
    p.state.bag = 'SWORD:1';
    g.offerWeapon(p, 'BOW', 2, 'P7');
    expect(p.state.weapon).toBe('SWORD');
    expect(p.state.weaponTier).toBe(1);
    expect(p.state.bag).toContain('BOW:2');
    // Empty-handed: the pickup is taken in hand.
    p.state.weapon = 'FIST';
    g.offerWeapon(p, 'GUN', 0, 'P8');
    expect(p.state.weapon).toBe('GUN');
    // Bán nhanh.
    p.state.weapon = 'SWORD';
    p.state.weaponTier = 1;
    const gold = (p.state.gold = 0);
    game.handleBuy(p.id, 'SELL_REST');
    expect(p.state.bag).toBe('SWORD:1');
    expect(p.state.weapon).toBe('SWORD');
    expect(p.state.gold - gold).toBe(Math.floor(weaponPrice('BOW', 2) * GOLD.sellFrac) + Math.floor(weaponPrice('GUN', 0) * GOLD.sellFrac));
  });

  it('Gọi sớm: a vote starts the next wave now and pays the team for the skipped seconds; not while someone is still picking', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    const [a, b] = players as [typeof players[0], typeof players[0]];
    let t = run(game, players, 0, 1);
    const g = game as unknown as { mode: string; elapsed: number };
    g.mode = 'BREAK';
    match.castle!.wave = 1;
    match.castle!.breakUntil = t + CASTLE.breakSeconds;
    a.state.perkOffer = '';
    b.state.perkOffer = 'POWER,HASTE,CRIT';
    const gold = a.state.gold;
    game.handleBuy(a.id, 'CALL');
    game.handleBuy(b.id, 'CALL');
    expect(match.castle!.callNeed).toBe(2);
    expect(match.castle!.breakUntil).toBeGreaterThan(t + 5); // b is still picking a card
    b.state.perkOffer = '';
    t = run(game, players, t, 0.1);
    expect(match.castle!.breakUntil).toBeLessThan(t + 2);
    expect(a.state.gold - gold).toBe(CASTLE.callGoldMax);
    // Pressing again takes the vote back.
    g.mode = 'BREAK';
    match.castle!.breakUntil = g.elapsed + CASTLE.breakSeconds;
    game.handleBuy(a.id, 'CALL');
    game.handleBuy(a.id, 'CALL');
    expect(match.castle!.callers).toBe('');
  });

  it('Đồ boss: the team drafts the boss loot in order of cống hiến; picks on your turn, the best left on timeout, gold for the rest', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { BOSS_LOOT, RELIC, parseDraft, parseKit } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(3);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const [a, b, c] = players as [typeof players[0], typeof players[0], typeof players[0]];
    for (const p of players) {
      p.state.weapon = 'SWORD';
      p.state.bag = 'SWORD:0';
    }
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as Spawner & { relics: { bossFightStart(): void; bossDefeated(k: string, t: number): number }; damage(b: unknown, n: number, by: unknown, t: number, o: object): void };
    g.relics.bossFightStart();
    const boss = g.spawn('MINOTAUR', t, 5, 0, { x: 30, z: 30 });
    g.damage(boss, 30, b, t, {}); // b did the most
    g.damage(boss, 10, a, t, {});
    g.relics.bossDefeated('MINOTAUR', t);
    let d = parseDraft(match.castle!.loot)!;
    expect(d.items).toEqual([...BOSS_LOOT.MINOTAUR!]);
    expect(d.order[0]).toBe(b.id);
    expect(d.order[1]).toBe(a.id);
    // Not a's turn yet.
    game.handleBuy(a.id, 'L0');
    expect(parseDraft(match.castle!.loot)!.items.length).toBe(2);
    // b takes the phụ kiện (Vòng Sừng).
    game.handleBuy(b.id, 'L1');
    expect(parseKit(b.state.kit).acc).toBe('HORN');
    // No timer: a can take their time (the draft stays open), then picks the mace.
    t = run(game, players, t, 30);
    expect(parseDraft(match.castle!.loot)!.turn).toBe(1);
    expect(a.state.bag).not.toContain('MACE:3');
    game.handleBuy(a.id, 'L0');
    expect(a.state.bag).toContain('MACE:3');
    expect(a.state.weapon).toBe('SWORD'); // still holding their own weapon
    // Nothing left for c: paid in gold instead.
    expect(match.castle!.loot).toBe('');
    expect(c.state.gold).toBeGreaterThan(0);
    void d;
  });

  it('boss weapons and phụ kiện: Cung Hỏa Long bursts into fire, Chùy Gai stuns, Cánh Hỏa Long speeds you up, Linh Hồn Sói follows you', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { RELIC } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null; spawnEffect?: (kind: string) => { until: number; x: number; z: number; y: number; yaw: number; y1: number; y2: number } }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    (ctx as { spawnEffect?: (kind: string) => object }).spawnEffect = (kind) => {
      kinds.push(kind);
      return { until: 99, x: 0, z: 0, y: 0, yaw: 0, y1: 0, y2: 0 };
    };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'DRAGONBOW';
    p.state.bag = 'DRAGONBOW:3';
    p.state.weaponTier = 3;
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as Spawner;
    const m = g.spawn('YETI', t, 50, 2, { x: 30, z: 30 });
    (m as unknown as { stunUntil: number; burnUntil: number }).stunUntil = t + 99;
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds).toContain('EXPLODE');
    expect((m as unknown as { burnUntil: number }).burnUntil).toBeGreaterThan(t);
    // Chùy Gai: a hit stuns.
    p.state.weapon = 'MACE';
    p.state.bag = 'MACE:3';
    const near = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 23.6 }) as unknown as { stunUntil: number };
    t = run(game, players, t, 1);
    game.handleAttack(p.id, t, 0, 0);
    expect(near.stunUntil).toBeGreaterThan(t);
    // Cánh Hỏa Long: faster on foot.
    const before = p.state.moveMul;
    p.state.kit = '0:0::WINGS';
    t = run(game, players, t, 0.1);
    expect(p.state.moveMul).toBeCloseTo(before * (1 + RELIC.wingsSpeed), 3);
    // Linh Hồn Sói: a spirit wolf appears at your side.
    p.state.kit = '0:0::SPIRIT';
    run(game, players, t, 0.1);
    expect(kinds).toContain('ALLY_WOLF');
  });

  it('Cầu dây: you can walk from tower top to tower top along the wall, and from a tower to the keep terrace; the wall walk below stays open', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CORNER, CASTLE_TOWER_TOP, WALL_TOP, MAP } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    // Keep walking (fresh input every 0.1 s).
    let t = 0;
    const walk = (dx: number, dz: number, seconds: number) => {
      for (let k = 0; k < seconds * 10; k++) {
        hold(p, dx, dz, 0.1);
        t = run(game, players, t, 0.1);
      }
    };
    // Along the north wall (just inside it): from the east tower top heading west.
    const { castleRopeBridges } = await import('@sp/shared');
    const north = castleRopeBridges()[0]!;
    p.sim.reset(CORNER.at, north.az, 0);
    p.sim.state.y = CASTLE_TOWER_TOP;
    walk(-1, 0, 3);
    expect(p.sim.state.x).toBeLessThan(0);
    expect(p.sim.state.y).toBeCloseTo(CASTLE_TOWER_TOP, 0);
    // Diagonal: from a tower top to the keep terrace.
    p.sim.reset(CORNER.at - 1, CORNER.at - 1, 0);
    p.sim.state.y = CASTLE_TOWER_TOP;
    walk(-0.7071, -0.7071, 2.5);
    expect(p.sim.state.x).toBeLessThan(6);
    expect(p.sim.state.y).toBeCloseTo(CASTLE_TOWER_TOP, 0);
    // Under the bridge, the wall walk is still walkable.
    p.sim.reset(-4, (MAP.wallIn + MAP.wallOut) / 2, 0);
    p.sim.state.y = WALL_TOP;
    walk(1, 0, 1.5);
    expect(p.sim.state.x).toBeGreaterThan(0);
    expect(p.sim.state.y).toBeCloseTo(WALL_TOP, 0);
  });

  it('bots heading out through a gate on the far side walk round the keep instead of into it', async () => {
    const { castleWaypoint, segmentHitsKeep } = await import('../Castle/NPCStrategy.ts');
    const { KEEP, MAP } = await import('@sp/shared');
    // North of the keep, the target outside the south gate.
    const w = castleWaypoint(1, -KEEP.lowHalf - 0.3, 0, MAP.wallOut + 5);
    expect(segmentHitsKeep(1, -KEEP.lowHalf - 0.3, w.x, w.z)).toBe(false);
  });

  it('Nhện Chúa webs someone off the wall and down to her, and hatches spiderlings', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MAP, WALL_TOP, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    const wall = sidePoint(0, (MAP.wallIn + MAP.wallOut) / 2, 6);
    p.sim.reset(wall.x, wall.z, 0);
    p.sim.state.y = WALL_TOP;
    let t = run(game, players, 0, 0.1);
    (game as unknown as Spawner).spawn('SPIDER_QUEEN', t, 3, 0, sidePoint(0, MAP.wallOut + 6, 6));
    let pulled = false;
    for (let i = 0; i < 80 && !pulled; i++) {
      t = run(game, players, t, 0.1);
      if (p.state.hookUntil > t) pulled = true;
    }
    expect(pulled).toBe(true);
    t = run(game, players, t, 6);
    expect(match.castle!.monsters.some((m) => m.kind === 'SPIDERLING')).toBe(true);
  });

  it('Mạng Nhện Chúa: she reels every player in range to her feet and holds them there', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { LORDS, MAP, sidePoint } = await import('@sp/shared');
    const { ctx, players } = makeContext(3);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    let t = run(game, players, 0, 0.1);
    const q = (game as unknown as Spawner).spawn('SPIDER_QUEEN', t, 3, 0, sidePoint(0, MAP.wallOut + 6, 6));
    t = run(game, players, t, LORDS.queenMassFirst + 0.3);
    const held = players.filter((p) => p.state.hookUntil > t + LORDS.queenMassRoot - 1.5 && p.state.stunUntil > t + LORDS.queenMassRoot - 1.5);
    expect(held.length).toBe(players.length);
    for (const p of players) expect(Math.hypot(p.state.hookX - q.m.x, p.state.hookZ - q.m.z)).toBeLessThan(6);
  });

  it('Hỏa Long: a hit shuts you in a volcano — stuck and burning; not again for a while', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { DRAGON_TRAP } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const spawned: string[] = [];
    (ctx as { spawnEffect?: (kind: string) => null }).spawnEffect = (kind) => {
      spawned.push(kind);
      return null;
    };
    const p = players[0]!;
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as { dragonTrap(p: unknown, t: number): void };
    const hp = p.state.hp;
    g.dragonTrap(p, t);
    expect(spawned).toContain('E_VOLCANO');
    expect(p.state.hookUntil).toBeCloseTo(t + DRAGON_TRAP.seconds, 3);
    t = run(game, players, t, DRAGON_TRAP.seconds);
    expect(p.state.hp).toBeLessThan(hp);
    spawned.length = 0;
    g.dragonTrap(p, t);
    expect(spawned).not.toContain('E_VOLCANO'); // cooling down
  });

  it('Thiên Đế comes in small and untouchable, floats everyone round it taking every Pháp Tướng, then grows with souls that must break first', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { THIEN_DE, hasAvatar, parseKit, formatKit } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const [a, b] = players as [typeof players[0], typeof players[0]];
    a.state.weapon = 'SWORD';
    a.state.weaponTier = 5;
    a.state.bag = 'SWORD:5';
    a.state.kit = formatKit({ ...parseKit(a.state.kit), armor: 3 });
    expect(hasAvatar(a.state.weaponTier, 3, parseKit(a.state.kit).lost)).toBe(true);
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o: object): void };
    const td = g.spawn('THIEN_DE', t, 1, 0, { x: 30, z: 40 });
    t = run(game, players, t, 0.5);
    const mon = match.castle!.monsters.find((m) => m.kind === 'THIEN_DE')!;
    expect(mon.elite).toBe('TINY');
    const hp0 = td.m.hp;
    g.damage(td, 100, a, t, {});
    expect(td.m.hp).toBe(hp0); // untouchable while small
    t = run(game, players, t, THIEN_DE.introTiny);
    // Floating round it; the Pháp Tướng is gone for good.
    for (const p of players) {
      expect(p.state.hookUntil).toBeGreaterThan(t);
      expect(Math.hypot(p.state.hookX - td.m.x, p.state.hookZ - td.m.z)).toBeCloseTo(THIEN_DE.holdRadius, 0);
    }
    expect(parseKit(a.state.kit).lost).toBe(1);
    expect(hasAvatar(a.state.weaponTier, parseKit(a.state.kit).armor, parseKit(a.state.kit).lost)).toBe(false);
    t = run(game, players, t, THIEN_DE.introHold);
    expect(mon.elite).toBe('');
    const souls = (game as unknown as { brains: Array<{ m: { elite: string; hp: number; state: string } }> }).brains.filter((x) => x.m.elite === 'SOUL');
    expect(souls.length).toBe(Math.max(THIEN_DE.soulsMin, 1));
    g.damage(td, 100, a, t, {});
    expect(td.m.hp).toBe(hp0); // the souls still stand
    for (const s of souls) g.damage(s, 1e9, b, t, { ult: true });
    t = run(game, players, t, 0.2);
    g.damage(td, 100, a, t, {});
    expect(td.m.hp).toBeLessThan(hp0);
  });

  it('Thiên Đế áp chế: while it lives nobody flies (no flying mount, no wings); after it falls they fly again', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { kitPinned, effectStep, createElementField, FLY_HEIGHT, TD_PRESSURE } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const p = players[0]!;
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o: object): void };
    const td = g.spawn('THIEN_DE', t, 1, 0, { x: 30, z: 40 }) as unknown as { m: { hp: number }; sp?: Record<string, number> };
    t = run(game, players, t, 0.1);
    expect(kitPinned(p.state.kit)).toBe(true);
    // The movement step: on a flying mount with the kit pinned, you stay on the ground.
    const step = effectStep((s) => { s.y = Math.max(0, s.y); s.grounded = s.y <= 0; }, createElementField(), { stunUntil: 0, hasteUntil: 0, cards: '', mount: 'DRAGON', kit: p.state.kit }, 'x');
    const st = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true } as never as { y: number };
    for (let i = 0; i < 60; i++) step(st as never, { dirX: 0, dirZ: 0, jump: false } as never, 1 / 30, i / 30);
    expect(st.y).toBeLessThan(0.5);
    const free = effectStep((s) => { s.y = Math.max(0, s.y); }, createElementField(), { stunUntil: 0, hasteUntil: 0, cards: '', mount: 'DRAGON', kit: '0:0:' }, 'x');
    const st2 = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true } as never as { y: number };
    for (let i = 0; i < 60; i++) free(st2 as never, { dirX: 0, dirZ: 0, jump: false } as never, 1 / 30, i / 30);
    expect(st2.y).toBeGreaterThan(FLY_HEIGHT * 0.5);
    // Áp chế: slower feet, weaker and slower hits.
    const walk = (kit: string) => {
      const f = effectStep((s, _i, dt) => { s.vx = 5; s.x += 5 * dt; s.grounded = true; }, createElementField(), { stunUntil: 0, hasteUntil: 0, cards: '', kit }, 'x');
      const s0 = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true } as never as { x: number };
      for (let i = 0; i < 30; i++) f(s0 as never, { dirX: 1, dirZ: 0, jump: false } as never, 1 / 30, i / 30);
      return s0.x;
    };
    expect(walk(p.state.kit) / walk('0:0:')).toBeCloseTo(TD_PRESSURE.move, 2);
    const sk = g.spawn('SKELETON', t, 50, 2, { x: 60, z: 60 });
    const h0 = sk.m.hp;
    g.damage(sk, 10, p, t, {});
    expect(h0 - sk.m.hp).toBeCloseTo(10 * TD_PRESSURE.damage, 3);
    const ready = (game as unknown as { attackReady: Map<string, number> }).attackReady;
    p.state.weapon = 'SWORD';
    p.state.bag = 'SWORD:0';
    game.handleAttack(p.id, t, 0, 0);
    const slow = ready.get(p.id)! - t;
    // It falls: flying comes back.
    td.sp = { ...(td.sp ?? {}), immune: 0, born: -100, held: 1, grown: 1 };
    g.damage(td, 1e9, p, t, { ult: true });
    t = run(game, players, t, 0.3);
    expect(kitPinned(p.state.kit)).toBe(false);
    t = run(game, players, t, 3);
    game.handleAttack(p.id, t, 0, 0);
    expect(slow / (ready.get(p.id)! - t)).toBeCloseTo(TD_PRESSURE.attack, 1);
  });

  it('Lang Vương pounces on you and howls up a pack; at phase 2 the night falls', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MAP, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    const p = players[0]!;
    const spot = sidePoint(0, MAP.wallOut + 4, 0);
    p.sim.reset(spot.x, spot.z, 0);
    let t = run(game, players, 0, 0.1);
    const king = (game as unknown as Spawner).spawn('WOLF_KING', t, 3, 0, sidePoint(0, MAP.wallOut + 12, 0));
    const hp = p.state.hp;
    t = run(game, players, t, 7);
    expect(kinds).toContain('CHARGE');
    expect(p.state.hp).toBeLessThan(hp);
    expect(match.castle!.monsters.some((m) => m.kind === 'WOLF')).toBe(true);
    (king.m as unknown as { phase: number }).phase = 2;
    run(game, players, t, 0.2);
    expect(match.castle!.night).toBeGreaterThan(0);
  });

  it('Hắc Ám Pháp Vương blinks, wards, raises the fallen and throws dark bolts', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MAP, sidePoint } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    const p = players[0]!;
    const spot = sidePoint(0, MAP.wallOut + 4, 0);
    p.sim.reset(spot.x, spot.z, 0);
    let t = run(game, players, 0, 0.1);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o: object): void };
    g.spawn('DARK_LORD', t, 3, 0, sidePoint(0, MAP.wallOut + 11, 0));
    const victim = g.spawn('SKELETON', t, 1, 0, sidePoint(0, MAP.wallOut + 9, 3));
    g.damage(victim, 999, p, t, {});
    t = run(game, players, t, 9);
    expect(kinds).toContain('DARK_BOLT');
    expect(kinds).toContain('BLINK');
    expect(kinds).toContain('UNDYING'); // the skeleton got up again
    expect(match.castle!.monsters.filter((m) => m.kind === 'SKELETON' && m.state !== 'DIE').length).toBeGreaterThan(0);
  });

  it('Hồn Binh: hits with a boss weapon now and then call that boss ghost (then a wait); plain weapons never do', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { HON_BINH_FX, HON_BINH_KINDS } = await import('@sp/shared');
    const calls = async (weapon: string, seconds: number): Promise<number[]> => {
      const { ctx, players } = makeContext(1);
      const game = new Castle();
      game.initialize(ctx);
      groundStart(players);
      const at: number[] = [];
      let now = 0;
      (ctx as { flash?: (kind: string, o: string, x: number, z: number, x2?: number, z2?: number, y1?: number, y2?: number) => null }).flash = (kind, _o, _x, _z, _x2, _z2, _y1, y2) => {
        if (kind === 'HON_BINH') {
          at.push(now);
          expect(HON_BINH_KINDS[y2 ?? -1]).toBe('MINOTAUR');
        }
        return null;
      };
      const p = players[0]!;
      p.sim.reset(0, 9.5, 0); // in the yard, south of the keep
      p.state.weapon = weapon;
      p.state.bag = `${weapon}:3`;
      p.state.weaponTier = 3;
      let t = run(game, players, 0, 0.1);
      const m = (game as unknown as Spawner).spawn('MINOTAUR', t, 50, 2, { x: 0, z: 11.6 }); // a boss: not knocked back
      (m as unknown as { stunUntil: number }).stunUntil = t + 999;
      for (let i = 0; i < seconds; i++) {
        now = t;
        game.handleAttack(p.id, t, 0, 0);
        t = run(game, players, t, 1);
      }
      return at;
    };
    const mace = await calls('MACE', 90);
    expect(mace.length).toBeGreaterThan(0);
    for (let i = 1; i < mace.length; i++) expect(mace[i]! - mace[i - 1]!).toBeGreaterThanOrEqual(HON_BINH_FX.cooldown - 0.01);
    expect((await calls('SWORD', 30)).length).toBe(0);
  });

  it('new looks: Kết Giới (Không Gian 3), Thập Tự Trảm (Katana), light beams (Bát Môn), the giant orb of Găng Nguyên Tố leaves no small orbs', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CROSS_SLASH, KET_GIOI, giantOrbSeconds } = await import('@sp/shared');
    const setup = () => {
      const { ctx, players } = makeContext(1);
      const game = new Castle();
      game.initialize(ctx);
      const kinds: string[] = [];
      const ends: Array<[number, number]> = [];
      (ctx as { flash?: (kind: string, o: string, x: number, z: number, x2?: number, z2?: number) => null }).flash = (kind, _o, _x, _z, x2, z2) => {
        kinds.push(kind);
        if (kind === 'LIGHT_BEAM') ends.push([x2 ?? 0, z2 ?? 0]);
        return null;
      };
      (ctx as { spawnEffect?: (kind: string) => object }).spawnEffect = (kind) => {
        kinds.push(kind);
        return { until: 99, x: 0, z: 0, y: 0, yaw: 0, y1: 0, y2: 0 };
      };
      const p = players[0]!;
      p.sim.reset(0, 9.5, 0);
      const t = run(game, players, 0, 0.1);
      const boss = (game as unknown as Spawner).spawn('MINOTAUR', t, 50, 2, { x: 0, z: 11.8 });
      (boss as unknown as { stunUntil: number }).stunUntil = t + 999;
      return { game, players, p, kinds, ends, t, boss };
    };
    // Không Gian 3: a cube holds them where you land.
    {
      const { game, p, kinds, t } = setup();
      const m = (game as unknown as Spawner).spawn('SKELETON', t, 50, 2, { x: 2.5, z: 12.5 }) as unknown as { stunUntil: number };
      p.state.element = 'BLINK';
      p.state.elementLevel = 3;
      expect(game.elementCast('BLINK', p.id, 2.5, 12.5, t)).toBeTruthy();
      expect(kinds).toContain('KET_GIOI');
      expect(m.stunUntil).toBeGreaterThan(t + KET_GIOI.seconds - 0.5);
    }
    // Katana (Truyền thuyết): the cross every few cuts.
    {
      const s0 = setup();
      const { game, players, p, kinds } = s0;
      let t = s0.t;
      p.state.weapon = 'KATANA';
      p.state.bag = 'KATANA:3';
      p.state.weaponTier = 3;
      for (let i = 0; i < CROSS_SLASH.every; i++) {
        game.handleAttack(p.id, t, 0, 0);
        t = run(game, players, t, 0.6);
      }
      expect(kinds).toContain('CROSS_SLASH');
    }
    // Bát Môn: every punch a beam, tilted left then right.
    {
      const s0 = setup();
      const { game, players, p, kinds, ends } = s0;
      let t = s0.t;
      p.state.weapon = 'BATMON';
      p.state.bag = 'BATMON:0';
      for (let i = 0; i < 2; i++) {
        game.handleAttack(p.id, t, 0, 0);
        t = run(game, players, t, 0.8);
      }
      expect(kinds.filter((k) => k === 'LIGHT_BEAM').length).toBe(2);
      expect(Math.sign(ends[0]![0])).not.toBe(Math.sign(ends[1]![0]));
    }
    // Găng Nguyên Tố (top tier): when the giant orb fades nothing flies out of it any more (only the Thái Cực mill follows).
    {
      const s0 = setup();
      const { game, players, p, kinds } = s0;
      let t = s0.t;
      p.state.weapon = 'GAUNTLET';
      p.state.bag = 'GAUNTLET:3';
      p.state.weaponTier = 3;
      p.state.element = 'FIRE';
      game.handleAttack(p.id, t, 0, 0);
      const before = kinds.filter((k) => k === 'EORB').length;
      t = run(game, players, t, giantOrbSeconds(3) + 0.6);
      expect(kinds.filter((k) => k === 'EORB').length).toBe(before);
    }
  });

  it('Sân thử Thủ Thành: no waves until asked, nothing can be lost, any weapon / card / element / gear / monster at once', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { parseKit, parsePerks } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    match.castleSandbox = true;
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players);
    const p = players[0]!;
    let t = run(game, players, 0, 30);
    expect(match.castle!.wave).toBe(0); // no wave by itself
    game.handleSandbox(p.id, 'weapon:DARKSTAFF:5');
    expect(p.state.weapon).toBe('DARKSTAFF');
    expect(p.state.weaponTier).toBe(5);
    game.handleSandbox(p.id, 'weapon:DARKSTAFF:1'); // lower is fine too
    expect(p.state.weaponTier).toBe(1);
    game.handleSandbox(p.id, 'perk:CRIT:3');
    expect(parsePerks(p.state.perks).CRIT).toBe(3);
    game.handleSandbox(p.id, 'element:BLINK:3');
    expect(p.state.element).toBe('BLINK');
    expect(p.state.elementLevel).toBe(3);
    game.handleSandbox(p.id, 'acc:WINGS');
    game.handleSandbox(p.id, 'guard:C');
    game.handleSandbox(p.id, 'armor:3');
    expect(parseKit(p.state.kit)).toMatchObject({ acc: 'WINGS', guard: 'C', armor: 3 });
    game.handleSandbox(p.id, 'mount:DRAGON:3');
    expect(p.state.mount).toBe('DRAGON');
    game.handleSandbox(p.id, 'spawn:WOLF_KING:1');
    expect(match.castle!.monsters.some((m) => m.kind === 'WOLF_KING')).toBe(true);
    // Bất tử: hits do nothing.
    const hp = p.state.hp;
    (game as unknown as { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void }).hurt(p, 50, 0, 0, t, 0, 0);
    expect(p.state.hp).toBe(hp);
    game.handleSandbox(p.id, 'clear');
    t = run(game, players, t, 0.5);
    expect(match.castle!.monsters.filter((m) => m.state !== 'DIE').length).toBe(0);
    // Asked for wave 3: it starts (the boss), and the castle cannot fall.
    game.handleSandbox(p.id, 'wave:3');
    t = run(game, players, t, 4);
    expect(match.castle!.wave).toBe(3);
    match.castle!.keep = 1;
    run(game, players, t, 0.2);
    expect(match.castle!.keep).toBeGreaterThan(1);
  });

  it('the break gives at least 10 s to shop once everyone picked a card', async () => {
    const { CASTLE } = await import('@sp/shared');
    expect(CASTLE.readySeconds).toBeGreaterThanOrEqual(10);
    expect(CASTLE.breakSeconds).toBeGreaterThan(CASTLE.readySeconds);
  });

  it('Truyền thuyết: the bow rains arrows every 4th shot, the frost gun leaves icy ground', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { LEGEND } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    p.state.weapon = 'BOW';
    p.state.bag = 'BOW:3';
    p.state.weaponTier = 3;
    let t = run(game, players, 0, 0.1);
    for (let i = 0; i < LEGEND.rainEvery; i++) {
      game.handleAttack(p.id, t, 0, 0);
      t = run(game, players, t, 1.6);
    }
    expect(kinds).toContain('ARROW_RAIN');
  });

  it('just revived: 3 seconds without taking damage', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as { standUp(p: unknown, hp: number, t: number): void; hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void };
    const p = players[0]!;
    g.standUp(p, 50, 10);
    g.hurt(p, 30, 0, 0, 11, 0, 0);
    expect(p.state.hp).toBe(50);
    g.hurt(p, 30, 0, 0, 13.5, 0, 0);
    expect(p.state.hp).toBeLessThan(50);
  });

  it('Katana sends sword energy far; Kiếm Dài calls a giant phantom sword (sideways arc / overhead line)', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    let t = run(game, players, 0, 0.1);
    const use = (w: string, tier: number) => {
      p.state.weapon = w;
      p.state.weaponTier = tier;
      p.state.bag = `${w}:${tier}`;
    };
    // Katana: a monster 7 m away (out of the cut's reach) is hit by the sword energy.
    use('KATANA', 0);
    const far = g.spawn('SKELETON', t, 50, 2, { x: 30, z: 29 });
    (far as unknown as { stunUntil: number }).stunUntil = t + 99;
    const h0 = far.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds).toContain('ESLASH');
    expect(far.m.hp).toBeLessThan(h0);
    // Truyền thuyết: three waves.
    use('KATANA', 3);
    kinds.length = 0;
    t = run(game, players, t, 1.5);
    game.handleAttack(p.id, t, 0, 0);
    expect(kinds.filter((k) => k === 'ESLASH').length).toBe(3);
    // Kiếm Dài: the 3rd cut brings the giant sword (8 m out is reached).
    use('LONGSWORD', 0);
    kinds.length = 0;
    for (let i = 0; i < 3; i++) {
      t = run(game, players, t, 1.5);
      game.handleAttack(p.id, t, 0, 0);
    }
    expect(kinds.filter((k) => k === 'GIANT_SWORD').length).toBe(1);
  });

  it('Giáp adds health and cuts damage; Khiên blocks hits from the front; kills are counted for everyone to see', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { ARMOR, GUARDS, parseKit, maxHpFor } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void; damage(b: unknown, n: number, by: unknown, t: number): void };
    const p = players[0]!;
    p.state.gold = 1000;
    for (let i = 0; i < 4; i++) game.handleBuy(p.id, 'ARMOR');
    expect(parseKit(p.state.kit).armor).toBe(ARMOR.length);
    expect(p.state.gold).toBe(1000 - ARMOR.reduce((a, x) => a + x.price, 0));
    expect(p.state.hp).toBe(maxHpFor(3));
    // From behind: only the armour helps (−20%).
    p.sim.reset(0, 0, 0); // facing +z
    g.hurt(p, 20, 0, -5, 1, 0, 0);
    expect(p.state.hp).toBe(maxHpFor(3) - 16);
    // With the tower shield, a hit from the front loses 60% more.
    game.handleBuy(p.id, 'GUARD_T');
    expect(parseKit(p.state.kit).guard).toBe('T');
    expect(p.state.moveMul).toBeCloseTo(1 - GUARDS.T.slow, 5);
    const hp = p.state.hp;
    g.hurt(p, 20, 0, 5, 2, 0, 0);
    expect(hp - p.state.hp).toBe(Math.round(20 * 0.8 * (1 - GUARDS.T.block)));
    // Kills show up in the kit.
    const t = run(game, players, 0, 0.1);
    const m = g.spawn('SLIME', t, 1, 2, { x: 20, z: 20 });
    g.damage(m, 999, p, t);
    expect(parseKit(p.state.kit).kills).toBe(1);
  });

  it('bosses go through three phases; Thiên Đế floats, sweeps with twin swords (telegraphed), rains swords from phase 2', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { THIEN_DE, bossPhase } = await import('@sp/shared');
    expect(bossPhase(100, 100)).toBe(1);
    expect(bossPhase(60, 100)).toBe(2);
    expect(bossPhase(30, 100)).toBe(3);
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o?: object): void };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    const kinds: string[] = [];
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      kinds.push(kind);
      return null;
    };
    let t = run(game, players, 0, 0.1);
    const td = g.spawn('THIEN_DE', t, 1, 2, { x: 30, z: 26 }) as unknown as { m: { y: number; hp: number; maxHp: number; phase: number }; sp?: Record<string, number> };
    td.sp = { born: -100, held: 1, grown: 1 }; // past its entrance (tested on its own), no souls
    t = run(game, players, t, 0.2);
    expect(td.m.y).toBeGreaterThan(1);
    t = run(game, players, t, 4);
    expect(kinds).toContain('TD_SWEEP_WARN');
    expect(kinds).toContain('TD_SWEEP');
    expect(p.state.hp).toBeLessThan(100);
    g.damage(td, (td.m.maxHp * 0.4) / 0.8, p, t, { magic: true }); // ÷ áp chế (−20% while it lives)
    expect(td.m.phase).toBe(2);
    p.state.hp = 100;
    p.state.downed = false;
    kinds.length = 0;
    t = run(game, players, t, THIEN_DE.rainEvery + 2);
    expect(kinds).toContain('SWORD_RAIN');
  });

  it('walls block shots both ways: arrows stop in the wall, players cannot shoot or hit through it', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { sidePoint, MAP } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { arrows: unknown[] };
    const p = players[0]!;
    // Behind the north wall (inside), away from the doorway.
    const inside = sidePoint(0, MAP.wallIn - 0.8, 7);
    p.sim.reset(inside.x, inside.z, Math.PI);
    p.state.weapon = 'GUN';
    p.state.bag = 'GUN:0';
    let t = run(game, players, 0, 0.1);
    const out = sidePoint(0, MAP.wallOut + 3, 7);
    const m = g.spawn('SKELETON', t, 50, 0, out);
    const hp = m.m.hp;
    const yaw = Math.atan2(out.x - inside.x, out.z - inside.z);
    game.handleAttack(p.id, t, yaw, 0);
    expect(m.m.hp).toBe(hp); // the wall took the bullet
    // An archer outside shooting at the player behind the wall: the arrow sticks in the wall.
    const arch = g.spawn('ARCHER', t, 50, 0, sidePoint(0, MAP.wallOut + 9, 7));
    void arch;
    t = run(game, players, t, 4);
    expect(p.state.hp).toBe(100);
  });

  it('swimming in the moat: no attacks for players, no bites for monsters; no jumping out', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MOAT, sidePoint, castleStep, createCastleWorld } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner;
    const p = players[0]!;
    const water = sidePoint(0, (MOAT.rIn + MOAT.rOut) / 2, 8);
    p.sim.reset(water.x, water.z, 0);
    let t = run(game, players, 0, 0.1);
    const m = g.spawn('SKELETON', t, 50, 0, { x: water.x, z: water.z + 1.2 });
    const hp = m.m.hp;
    game.handleAttack(p.id, t, 0, 0);
    expect(m.m.hp).toBe(hp); // swimming: no swing
    t = run(game, players, t, 2);
    expect(p.state.hp).toBe(100); // the skeleton swims too: no bite
    // No jumping in the water.
    const cw = createCastleWorld();
    const step = castleStep(cw);
    const s = { x: water.x, y: 0, z: water.z, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true, airJumps: 0 };
    step(s, { dirX: 0, dirZ: 0, jump: true }, 1 / 60, 0);
    expect(s.vy).toBeLessThanOrEqual(0);
  });

  it('Đêm Cá Mập: the sharks leap at players on the moat banks', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MOAT, sidePoint } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    (game as unknown as { sharkWave: boolean }).sharkWave = true;
    let leaps = 0;
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      if (kind === 'SHARK_LEAP') leaps++;
      return null;
    };
    let t = 0;
    // Walk along the inner bank of every side until bitten.
    for (let k = 0; k < 40 && p.state.hp >= 100; k++) {
      const at = sidePoint(k % 4, MOAT.rIn - 1, ((k * 7) % 30) - 15);
      p.sim.reset(at.x, at.z, 0);
      t = run(game, players, t, 0.5);
    }
    expect(p.state.hp).toBeLessThan(100);
    expect(leaps).toBeGreaterThan(0);
  });

  it('Đêm Titan: small titans grab and throw players, big ones stomp; titan napes take ×3; night falls', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { NAPE, waveTheme, WAVE_THEMES } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o?: object): void };
    const p = players[0]!;
    p.sim.reset(30, 22, 0);
    let t = run(game, players, 0, 0.1);
    g.spawn('TITAN_S', t, 1, 2, { x: 30, z: 25 });
    for (let k = 0; k < 60 && !(p.state.stunUntil > t); k++) t = run(game, players, t, 1 / 60);
    expect(p.state.stunUntil).toBeGreaterThan(t);
    t = run(game, players, t, 0.2);
    expect(p.state.hookY).toBeGreaterThan(2); // held up in front of its face
    t = run(game, players, t, 0.6);
    expect(p.state.hookY).toBeLessThan(1); // thrown…
    expect(Math.hypot(p.state.hookX - 30, p.state.hookZ - 25)).toBeGreaterThan(6); // …far
    // Big titan: a hit at the nape (standing right there) is ×3.
    const big = g.spawn('TITAN_L', t, 10, 0, { x: -30, z: -30 });
    big.m.yaw = 0;
    const n = { x: -30, y: NAPE.TITAN_L!.height * 0.5, z: -30 - 1.7 * 0.95 };
    p.sim.reset(n.x, n.z - 0.5, 0);
    p.sim.state.y = n.y - 1;
    const h0 = big.m.hp;
    g.damage(big, 10, p, t, { weapon: true });
    expect(h0 - big.m.hp).toBeCloseTo(30, 0);
    const night = WAVE_THEMES.findIndex((x) => x.night && x.name.includes('TITAN'));
    expect(WAVE_THEMES.filter((x) => x.night).length).toBe(6);
    expect(night).toBeGreaterThanOrEqual(0);
    let w = 1;
    while (waveTheme(w) !== WAVE_THEMES[night]) w++;
    expect(waveTheme(w)?.name).toContain('TITAN');
    const { nightSky } = await import('@sp/shared');
    expect(nightSky(w)).toBe(0x3a0c0c);
    expect(nightSky(1)).toBe(0);
  });

  it('Cự Nhân kicks players at its feet flying and throws boulder volleys; monsters hit harder each wave; adaptive health; new elites', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { monsterDamageMul, adaptiveHpMul, ELITE_FX } = await import('@sp/shared');
    expect(monsterDamageMul(1)).toBe(1);
    expect(monsterDamageMul(11)).toBeCloseTo(1.8, 5);
    expect(adaptiveHpMul([{ tier: 0, cards: 0, awakened: false }])).toBe(1);
    expect(adaptiveHpMul([{ tier: 5, cards: 20, awakened: true }])).toBe(2.4);
    const { ctx, players, match } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    const g = game as unknown as Spawner & { damage(b: unknown, n: number, by: unknown, t: number, o?: object): void };
    const [p, q] = players as [typeof players[number], typeof players[number]];
    let t = run(game, players, 0, 0.1);
    const boss = g.spawn('COLOSSUS', t, 1, 2, { x: 0, z: 40 });
    p.sim.reset(0, 38, 0);
    q.sim.reset(12, 40, 0);
    let rocks = 0;
    let kicks = 0;
    (ctx as { flash?: (kind: string) => null }).flash = (kind) => {
      if (kind === 'ROCK_THROW') rocks++;
      if (kind === 'KICK') kicks++;
      return null;
    };
    t = run(game, players, t, 0.2);
    expect(kicks).toBe(1);
    expect(p.state.hp).toBeLessThan(100);
    t = run(game, players, t, 3);
    expect(rocks).toBeGreaterThanOrEqual(2);
    void boss;
    // Bất khuất: back up once.
    const u = g.spawn('SKELETON', t, 1, 1, { x: 40, z: 0 }) as unknown as { m: { hp: number; maxHp: number; state: string }; elite: string };
    u.elite = 'UNDYING';
    g.damage(u, 999, p, t);
    expect(u.m.state).not.toBe('DIE');
    expect(u.m.hp).toBe(Math.round(u.m.maxHp * ELITE_FX.undyingHp));
    g.damage(u, 999, p, t);
    expect(u.m.state).toBe('DIE');
    // Phân thân: splits in two.
    const before = match.castle!.monsters.length;
    const sp = g.spawn('SLIME', t, 1, 1, { x: 40, z: 5 }) as unknown as { elite: string };
    sp.elite = 'SPLIT';
    g.damage(sp, 999, p, t);
    expect(match.castle!.monsters.length).toBe(before + 1 + ELITE_FX.splitCount);
  });

  it('mount skills: each mount casts its own skill by itself when monsters are in range (not before)', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, MOUNT_IDS } = await import('@sp/shared');
    for (const id of MOUNT_IDS) {
      const { ctx, players, match } = makeContext(1);
      const game = new Castle();
      game.initialize(ctx);
      const p = players[0]!;
      p.state.gold = 500;
      p.sim.reset(-30, -30, 0);
      game.handleBuy(p.id, `M_${id}` as never);
      expect(p.state.mount, id).toBe(id);
      let t = run(game, players, 0, CASTLE.prepSeconds + 25);
      // Nothing near: the skill waits.
      p.sim.reset(-30, -30, 0);
      t = run(game, players, t, 0.5);
      expect(p.state.mountReady, id).toBe(0);
      p.sim.reset(30, 22, 0);
      const mons = match.castle!.monsters.filter((m) => m.state !== 'DIE' && m.y < 2).slice(0, 4);
      expect(mons.length, id).toBeGreaterThan(1);
      mons.forEach((m, i) => {
        m.x = 30 + (i % 2) - 0.5;
        m.z = 24.5 + Math.floor(i / 2);
      });
      const before = mons.reduce((a, m) => a + m.hp, 0);
      t = run(game, players, t, 1.5);
      expect(p.state.mountReady, id).toBeGreaterThan(t - 1.6);
      const after = mons.reduce((a, m) => a + Math.max(0, m.hp), 0);
      expect(after, id).toBeLessThan(before);
    }
  });

  it('mount upgrades: two levels, each one costs gold, adds health and speed, shown on the ridden mount', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MOUNTS, MOUNT_SELL_FRAC, mountHpMax, mountLevelOf, mountUpgradePrice, mountValue } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.gold = 1000;
    game.handleBuy(p.id, 'U_WOLF');
    expect(p.state.gold).toBe(1000); // not owned yet
    game.handleBuy(p.id, 'M_WOLF');
    expect(mountLevelOf(p.state.mounts, 'WOLF')).toBe(1);
    expect(p.state.mountHp).toBe(MOUNTS.WOLF.hp);
    const speed1 = p.state.moveMul;
    let gold = p.state.gold;
    game.handleBuy(p.id, 'U_WOLF');
    expect(p.state.gold).toBe(gold - mountUpgradePrice('WOLF', 1));
    expect(mountLevelOf(p.state.mounts, 'WOLF')).toBe(2);
    expect(p.state.moveMul).toBeGreaterThan(speed1);
    gold = p.state.gold;
    game.handleBuy(p.id, 'U_WOLF');
    expect(p.state.gold).toBe(gold - mountUpgradePrice('WOLF', 2));
    expect(mountLevelOf(p.state.mounts, 'WOLF')).toBe(3);
    expect(p.state.mountHp).toBe(mountHpMax('WOLF', 3));
    expect(mountHpMax('WOLF', 3)).toBeGreaterThan(MOUNTS.WOLF.hp);
    gold = p.state.gold;
    game.handleBuy(p.id, 'U_WOLF');
    expect(p.state.gold).toBe(gold); // already max
    // Up to 3 mounts; switch between them (each keeps its own health); sell one for room.
    game.handleBuy(p.id, 'M_HORSE');
    game.handleBuy(p.id, 'M_BULL');
    expect(p.state.mount).toBe('BULL');
    gold = p.state.gold;
    game.handleBuy(p.id, 'M_EAGLE');
    expect(p.state.gold).toBe(gold); // full
    game.handleBuy(p.id, 'R_WOLF');
    expect(p.state.mount).toBe('WOLF');
    expect(p.state.moveMul).toBeGreaterThan(MOUNTS.WOLF.speedMul);
    (game as unknown as { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void }).hurt(p, 20, 0, 0, 1, 0, 0);
    game.handleBuy(p.id, 'R_HORSE');
    expect(p.state.mountHp).toBe(MOUNTS.HORSE.hp);
    game.handleBuy(p.id, 'R_WOLF');
    expect(p.state.mountHp).toBe(mountHpMax('WOLF', 3) - 20);
    gold = p.state.gold;
    game.handleBuy(p.id, 'X_WOLF');
    expect(p.state.mount).toBe('');
    expect(p.state.gold).toBe(gold + Math.floor(mountValue('WOLF', 3) * MOUNT_SELL_FRAC));
    expect(mountLevelOf(p.state.mounts, 'WOLF')).toBe(0);
    game.handleBuy(p.id, 'M_EAGLE');
    expect(p.state.mount).toBe('EAGLE');
    // G gets off and back on the last one.
    game.handleMount(p.id);
    expect(p.state.mount).toBe('');
    game.handleMount(p.id);
    expect(p.state.mount).toBe('EAGLE');
  });

  it('Tru Trăng scares monsters away and its spirit wolves bite; the eagle flies', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, FLY_HEIGHT, effectStep, createElementField } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.gold = 500;
    game.handleBuy(p.id, 'M_WOLF');
    let t = run(game, players, 0, CASTLE.prepSeconds + 25);
    p.sim.reset(30, 22, 0);
    const mons = match.castle!.monsters.filter((m) => m.state !== 'DIE' && m.y < 2 && m.kind !== 'BOMBER').slice(0, 3);
    mons.forEach((m, i) => {
      m.x = 29 + i;
      m.z = 26;
    });
    t = run(game, players, t, 0.1);
    const d0 = Math.hypot(mons[0]!.x - 30, mons[0]!.z - 22);
    t = run(game, players, t, 0.5);
    expect(Math.hypot(mons[0]!.x - 30, mons[0]!.z - 22)).toBeGreaterThan(d0);
    // The eagle is a flying mount.
    const q = makeContext(1);
    const g2 = new Castle();
    g2.initialize(q.ctx);
    const e = q.players[0]!;
    e.state.gold = 500;
    g2.handleBuy(e.id, 'M_EAGLE');
    const step = effectStep(g2.step!, createElementField(), e.state, e.id);
    for (let i = 0; i < 180; i++) step(e.sim.state, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, i / 60);
    expect(e.sim.state.y).toBeGreaterThan(FLY_HEIGHT - 0.5);
  });

  it('mounts: buy the dragon, it flies; hits land on the mount; G gets off and on', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { MOUNTS, FLY_HEIGHT, effectStep, createElementField } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    groundStart(players); // (these start down in the courtyard, not on the keep roof)
    const p = players[0]!;
    p.state.gold = 200;
    game.handleBuy(p.id, 'M_DRAGON');
    expect(p.state.mount).toBe('DRAGON');
    expect(p.state.moveMul).toBe(MOUNTS.DRAGON.speedMul);
    const step = effectStep(game.step!, createElementField(), p.state, p.id);
    for (let i = 0; i < 180; i++) step(p.sim.state, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, i / 60);
    expect(p.sim.state.y).toBeGreaterThan(FLY_HEIGHT - 0.5);
    // Space climbs a level, C (down) dives two.
    step(p.sim.state, { dirX: 0, dirZ: 0, jump: true }, 1 / 60, 3);
    for (let i = 0; i < 180; i++) step(p.sim.state, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, 3 + i / 60);
    expect(p.sim.state.y).toBeGreaterThan(FLY_HEIGHT + 2.5);
    step(p.sim.state, { dirX: 0, dirZ: 0, jump: false, down: true }, 1 / 60, 6);
    step(p.sim.state, { dirX: 0, dirZ: 0, jump: false, down: true }, 1 / 60, 6.1);
    for (let i = 0; i < 180; i++) step(p.sim.state, { dirX: 0, dirZ: 0, jump: false }, 1 / 60, 7 + i / 60);
    expect(p.sim.state.y).toBeLessThan(FLY_HEIGHT - 2.5);
    (game as unknown as { hurt(p: unknown, n: number, x: number, z: number, t: number, s: number, st: number): void }).hurt(p, 30, 0, 0, 1, 0, 0);
    expect(p.state.hp).toBe(100);
    expect(p.state.mountHp).toBe(MOUNTS.DRAGON.hp - 30);
    game.handleMount(p.id);
    expect(p.state.mount).toBe('');
    expect(p.state.moveMul).toBe(1);
    game.handleMount(p.id);
    expect(p.state.mount).toBe('DRAGON');
  });

  it('element levels: the Nâng Nguyên Tố card raises the level; level 2 lightning chains to more monsters', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(2);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.element = 'THUNDER';
    p.state.perkOffer = 'ELEM';
    game.handlePick(p.id, 'ELEM');
    expect(p.state.elementLevel).toBe(2);
    const t = run(game, players, 0, CASTLE.prepSeconds + 20);
    const alive = match.castle!.monsters.filter((m) => m.state !== 'DIE');
    expect(alive.length).toBeGreaterThan(1);
    const [m1, m2] = alive as [typeof alive[number], typeof alive[number]];
    m1.x = 30; m1.z = 30; m2.x = 34; m2.z = 30;
    m1.hp = m1.maxHp = m2.hp = m2.maxHp = 100;
    game.elementCast('THUNDER', p.id, 30, 30, t);
    expect(m1.hp).toBeLessThan(100);
    expect(m2.hp).toBeLessThan(100); // 4 m away: only the chain reaches it
  });

  it('nguyên tố is picked once: free before wave 1, later only with a Đá Chuyển Hóa; another element costs a level', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, SHOP_EXTRAS } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.element = 'FIRE';
    p.state.gold = 1000;
    expect(match.castle!.wave).toBe(0);
    expect(game.allowElementPick(p.id)).toBe(true);
    game.handleBuy(p.id, 'ESWAP'); // nothing to buy before wave 1 (the pick is free)
    expect(p.state.gold).toBe(1000);
    run(game, players, 0, CASTLE.prepSeconds + 2);
    expect(match.castle!.wave).toBeGreaterThan(0);
    (game as unknown as { mode: string }).mode = 'BREAK';
    expect(game.allowElementPick(p.id)).toBe(false);
    p.state.elementLevel = 3;
    game.handleBuy(p.id, 'ESWAP');
    expect(p.state.gold).toBe(1000 - SHOP_EXTRAS.ESWAP.price);
    expect(p.state.elementRepick).toBe(true);
    expect(game.allowElementPick(p.id)).toBe(true);
    (game as unknown as { mode: string }).mode = 'WAVE';
    expect(game.allowElementPick(p.id)).toBe(true); // right away, even mid-wave
    game.onElementPicked(p.id, 'FIRE', 'WATER');
    expect(p.state.elementLevel).toBe(2);
    expect(p.state.elementRepick).toBe(false);
    expect(game.allowElementPick(p.id)).toBe(false);
    // Picking the same element again keeps the level (the stone is still used).
    game.handleBuy(p.id, 'ESWAP');
    game.onElementPicked(p.id, 'WATER', 'WATER');
    expect(p.state.elementLevel).toBe(2);
    expect(p.state.elementRepick).toBe(false);
  });

  it('the next wave waits for every person to pick; a class card is never taken for you, and can be turned down', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, SKIP_CLASS } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    let t = run(game, players, 0, CASTLE.prepSeconds + 2);
    expect(match.castle!.wave).toBe(1);
    const g = game as unknown as { mode: string };
    g.mode = 'BREAK';
    match.castle!.breakUntil = t + 1;
    p.state.perkOffer = 'POWER,HASTE,CRIT';
    p.state.classOffer = 'ARCHMAGE';
    t = run(game, players, t, 5);
    expect(match.castle!.wave).toBe(1); // still waiting for the pick
    game.handlePick(p.id, SKIP_CLASS);
    expect(p.state.classOffer).toBe('');
    expect(p.state.heroClass).toBe('');
    expect(p.state.perkOffer).not.toBe('');
    game.handlePick(p.id, 'POWER');
    run(game, players, t, 2);
    expect(match.castle!.wave).toBe(2);
    expect(p.state.heroClass).toBe('');
    // Several classes on offer: any of them can be taken.
    p.state.classOffer = 'ARCHMAGE,PALADIN';
    game.handlePick(p.id, 'PALADIN');
    expect(p.state.heroClass).toBe('PALADIN');
  });

  it('builds: at most 5 skill lines; Thẻ Kỹ Năng costs more each time; fast clears make monsters tougher', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, cardPrice, PERK_LINES_MAX } = await import('@sp/shared');
    expect([0, 1, 2, 3].map(cardPrice)).toEqual([60, 90, 130, 180]);
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.perks = 'POWER:1,HASTE:3,CRIT:2,VAMP:1,BLAST:1';
    expect(PERK_LINES_MAX).toBe(5);
    const deal = (game as unknown as { dealPerks(pl: unknown): string[] }).dealPerks.bind(game);
    for (let i = 0; i < 30; i++) for (const id of deal(p)) expect(['POWER', 'CRIT', 'VAMP', 'BLAST', 'FORGE', 'ELEM']).toContain(id);
    // Card prices climb.
    p.state.gold = 1000;
    game.handleBuy(p.id, 'CARD');
    expect(p.state.gold).toBe(1000 - 60);
    p.state.perkOffer = '';
    p.state.classOffer = '';
    game.handleBuy(p.id, 'CARD');
    expect(p.state.gold).toBe(1000 - 60 - 90);
    // Monsters that die as they come out: the next waves get tougher.
    const g = game as unknown as { lifetimes: number[]; gatesAtStart: number; adapt(): string; adaptive(): number };
    const before = g.adaptive();
    run(game, players, 0, 0.1);
    g.gatesAtStart = 0;
    g.lifetimes = new Array(10).fill(2);
    expect(g.adapt()).toContain('mạnh lên');
    expect(g.adaptive()).toBeGreaterThan(before);
    void CASTLE;
  });

  it('Thiên Kiếp: comes every 2 waves while someone holds Pháp Tướng (2, then 3 envoys); drops its own loot', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { BOSS_LOOT, CASTLE, MAX_TIER, formatKit, parseKit } = await import('@sp/shared');
    expect(BOSS_LOOT.THIEN_KIEP).toEqual(['W:KIEPSWORD', 'A:SOAR', 'A:PILL', 'G:K']);
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    p.state.weapon = 'SWORD';
    p.state.weaponTier = MAX_TIER;
    p.state.bag = `SWORD:${MAX_TIER}`;
    p.state.kit = formatKit({ ...parseKit(p.state.kit), armor: 3 });
    const g = game as unknown as { thienKiep(t: number): void; kiepLive: boolean };
    const envoys = () => match.castle!.monsters.filter((m) => m.kind === 'THIEN_KIEP' && m.state !== 'DIE').length;
    let t = run(game, players, 0, CASTLE.prepSeconds + 0.5); // wave 1 starts (not a boss wave)
    expect(match.castle!.wave).toBe(1);
    t = run(game, players, t, 3);
    expect(envoys()).toBe(2);
    expect(g.kiepLive).toBe(true);
    // Wave 2: too soon; wave 4 (wave 3 is a boss wave): one more envoy.
    match.castle!.wave = 2;
    g.thienKiep(t);
    t = run(game, players, t, 3);
    expect(envoys()).toBe(2);
    match.castle!.wave = 4;
    g.thienKiep(t);
    run(game, players, t, 3);
    expect(envoys()).toBe(5);
  });

  it('phụ kiện: as many as collected, all worn; Độ Kiếp Đan gets you up once a wave; Phi Thăng Linh Dực flies', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { hasAcc, kitAccs, parseKit, formatKit, effectStep, FLY_MIN, createElementField } = await import('@sp/shared');
    const { ctx, players } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const p = players[0]!;
    const relics = (game as unknown as { relics: { apply(pl: unknown, item: string, t: number): void } }).relics;
    relics.apply(p, 'A:WINGS', 0);
    relics.apply(p, 'A:PILL', 0);
    relics.apply(p, 'A:SOAR', 0);
    expect(kitAccs(parseKit(p.state.kit))).toEqual(['WINGS', 'PILL', 'SOAR']);
    expect(hasAcc(p.state.kit, 'WINGS') && hasAcc(p.state.kit, 'SOAR')).toBe(true);
    // Độ Kiếp Đan.
    const goDown = (game as unknown as { goDown(pl: unknown, t: number): void }).goDown.bind(game);
    goDown(p, 1);
    expect(p.state.downed).toBe(false);
    expect(p.state.hp).toBeGreaterThan(0);
    goDown(p, 2);
    expect(p.state.downed).toBe(true);
    // Wings: out of double jumps in the air, one more jump takes off.
    const base = (s: { y: number; vy: number; grounded: boolean }, _i: unknown, dt: number) => {
      s.vy -= 20 * dt;
      s.y += s.vy * dt;
      s.grounded = s.y <= 0;
      if (s.grounded) {
        s.y = 0;
        s.vy = 0;
      }
    };
    const status = { stunUntil: 0, hasteUntil: 0, cards: '', mount: '', kit: formatKit({ kills: 0, armor: 0, guard: '', acc: 'SOAR' }), weapon: '', weaponTier: 0, moveMul: 1 };
    const step = effectStep(base as never, createElementField(), status as never, 'me');
    const s = { x: 0, y: 3, z: 0, vx: 0, vy: 0, yaw: 0, grounded: false, airJumps: 5 } as never as { y: number; flyY?: number };
    step(s as never, { dirX: 0, dirZ: 0, jump: true, down: false } as never, 1 / 60, 0);
    expect(s.flyY).toBeGreaterThanOrEqual(FLY_MIN);
    for (let i = 0; i < 120; i++) step(s as never, { dirX: 0, dirZ: 0, jump: false, down: false } as never, 1 / 60, 0);
    expect(s.y).toBeGreaterThan(2); // still up there
  });

  it('every nguyên tố does something to monsters at level 1 and level 5', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, ELEMENT_IDS } = await import('@sp/shared');
    for (const el of ELEMENT_IDS) {
      for (const level of [1, 5]) {
        const { ctx, players, match } = makeContext(1);
        const { ElementEffect } = await import('@sp/shared/schema');
        (ctx as { spawnEffect?: (kind: string, owner: string, x: number, z: number, seconds: number) => unknown }).spawnEffect = (kind, owner, x, z) => {
          const e = new ElementEffect();
          e.kind = kind;
          e.owner = owner;
          e.x = x;
          e.z = z;
          return e;
        };
        const game = new Castle();
        game.initialize(ctx);
        let t = run(game, players, 0, CASTLE.prepSeconds + 12);
        const p = players[0]!;
        p.state.element = el;
        p.state.elementLevel = level;
        p.state.weapon = 'SWORD';
        p.state.weaponTier = 1;
        p.sim.reset(30, 24, 0);
        const mons = match.castle!.monsters.filter((m) => m.state !== 'DIE' && m.y < 2).slice(0, 4);
        expect(mons.length, el).toBeGreaterThan(0);
        for (const o of match.castle!.monsters) if (!mons.includes(o)) o.x = -60; // the others far away
        mons.forEach((m, i) => {
          m.x = 30 + (i % 2) * 1.2;
          m.z = 28 + Math.floor(i / 2) * 1.2;
          m.hp = m.maxHp = 500;
        });
        const at = { x: mons[0]!.x, z: mons[0]!.z };
        const pos = mons.map((m) => ({ x: m.x, z: m.z }));
        expect(game.elementCast(el, p.id, at.x, at.z, t), `${el} ${level}`).toBeTruthy();
        t = run(game, players, t, 0.5);
        const hurt = mons.some((m) => m.hp < 500);
        const moved = mons.some((m, i) => Math.hypot(m.x - pos[i]!.x, m.z - pos[i]!.z) > 3);
        const brains = (game as unknown as { brains: Array<{ m: unknown; confusedUntil: number; stunUntil: number }> }).brains;
        const lost = brains.some((b) => mons.includes(b.m as never) && b.confusedUntil > t);
        const slowed = (game as unknown as { elements: { poolSlow(x: number, z: number): number } }).elements.poolSlow(at.x, at.z) < 1;
        if (el === 'DARK') expect(lost, `${el} ${level}`).toBe(true);
        else if (el === 'WATER' && level === 1) expect(slowed, `${el} ${level}`).toBe(true);
        else if (el === 'WATER') expect(brains.some((b) => mons.includes(b.m as never) && b.stunUntil > t), `${el} ${level}`).toBe(true); // Thủy Ngục holds first
        else if (el === 'CLONE') {
          t = run(game, players, t, 3);
          expect(mons.some((m) => m.hp < 500), `${el} ${level}`).toBe(true);
        } else expect(hurt || moved, `${el} ${level}`).toBe(true);
      }
    }
  });

  it('nguyên tố never pulls, holds or throws a boss; crowd control wears off (Kháng khống chế)', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE, ELEMENT_CC } = await import('@sp/shared');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    const t = run(game, players, 0, CASTLE.prepSeconds + 12);
    const p = players[0]!;
    type Brain = { m: { x: number; z: number; y: number; kind: string }; stunUntil: number; lift?: unknown; ccImmuneUntil?: number };
    const g = game as unknown as { spawn(kind: string, t: number, hp: number, side: number, at: { x: number; z: number }): Brain; elements: { stun(b: Brain, s: number, t: number): void } };
    const boss = g.spawn('MINOTAUR', t, 1, 0, { x: 30, z: 30 });
    p.sim.reset(30, 20, 0);
    p.state.element = 'WATER';
    p.state.elementLevel = 5;
    game.elementCast('WATER', p.id, 33, 30, t); // Thủy Ngục 3 m away
    expect(Math.hypot(boss.m.x - 30, boss.m.z - 30)).toBeLessThan(0.01);
    expect(boss.lift).toBeUndefined();
    // A normal monster: control beyond ELEMENT_CC.max within the window → immune for a while.
    const mob = match.castle!.monsters.find((m) => m.state !== 'DIE' && m.kind !== 'MINOTAUR' && m.y < 2)!;
    const b = (game as unknown as { brains: Brain[] }).brains.find((x) => x.m === (mob as unknown))!;
    b.stunUntil = 0;
    g.elements.stun(b, 2, t);
    g.elements.stun(b, 2, t + 2.1);
    expect(b.ccImmuneUntil ?? 0).toBeGreaterThan(t + 2.1);
    const until = b.stunUntil;
    g.elements.stun(b, 2, t + 4.2);
    expect(b.stunUntil).toBe(until);
    expect(ELEMENT_CC.max).toBeLessThan(4);
  });

  it('Bão Táp carries monsters round its eye instead of piling them in the middle', async () => {
    const { Castle } = await import('../Castle/Logic.ts');
    const { CASTLE } = await import('@sp/shared');
    const { TEMPEST_RING } = await import('../Castle/Elements.ts');
    const { ctx, players, match } = makeContext(1);
    const game = new Castle();
    game.initialize(ctx);
    let t = run(game, players, 0, CASTLE.prepSeconds + 12);
    const p = players[0]!;
    p.state.element = 'WIND';
    p.state.elementLevel = 5;
    p.sim.reset(30, 20, 0);
    const mons = match.castle!.monsters.filter((m) => m.state !== 'DIE' && m.y < 2 && !['MINOTAUR', 'DRAGON', 'COLOSSUS', 'SLIME_KING'].includes(m.kind)).slice(0, 3);
    expect(mons.length).toBeGreaterThan(0);
    for (const o of match.castle!.monsters) if (!mons.includes(o)) o.x = -60;
    mons.forEach((m, i) => {
      m.x = 30 + (i - 1) * 1.5;
      m.z = 24;
      m.hp = m.maxHp = 5000;
    });
    expect(game.elementCast('WIND', p.id, 30, 30, t)).toBeTruthy();
    type Zone = { kind: string; x: number; z: number };
    const zones = (game as unknown as { elements: { zones: Zone[] } }).elements.zones;
    const zn = zones.find((z) => z.kind === 'TEMPEST')!;
    expect(zn).toBeTruthy();
    const angle = (m: { x: number; z: number }) => Math.atan2(m.z - zn.z, m.x - zn.x);
    t = run(game, players, t, 1);
    const a0 = mons.map(angle);
    t = run(game, players, t, 0.5);
    const held = mons.filter((m) => Math.hypot(m.x - zn.x, m.z - zn.z) < 4);
    expect(held.length).toBeGreaterThan(0);
    for (const m of held) {
      const d = Math.hypot(m.x - zn.x, m.z - zn.z);
      expect(d).toBeGreaterThan(TEMPEST_RING * 0.5);
      let turn = Math.abs(angle(m) - a0[mons.indexOf(m)]!);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      expect(turn).toBeGreaterThan(0.5);
    }
  });
});
