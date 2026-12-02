import { MAX_PLAYERS, SIM_DT, createRng, type Difficulty, type MinigameId } from '@sp/shared';
import { MatchState } from '@sp/shared/schema';
import { PlayerSim } from '../players/PlayerSim.ts';
import { addPlayer } from '../players/factory.ts';
import { NPCManager } from '../npc/NPCManager.ts';
import { MatchController } from './MatchController.ts';

export interface SimulatedMatch {
  winnerId: string;
  winnerDifficulty: string;
  rounds: number;
  games: readonly MinigameId[];
  ticks: number;
  phasesSeen: Set<string>;
}

const MAX_TICKS = 60 * 60 * 30; // 30 simulated minutes: a match must end well before this (Thủ Thành alone can take ~20)

/** Run a full bots-only match headless at the fixed simulation step. Throws if it never ends. */

const NON_CAST = new Set(['RESCUE', 'BUMP', 'SLASH', 'SHOT', 'BREATH', 'GATE_HIT', 'QUAKE', 'TORNADO', 'THRUST', 'HOOK', 'MSHOT', 'EXPLODE', 'GATE_BREAK', 'ENRAGE', 'ORB', 'SMASH', 'REPAIR', 'BOULDER', 'FLAME', 'POOL', 'FIELD', 'VORTEX', 'FIREPATCH', 'CLOUD', 'PORTAL', 'NIGHT', 'WAVE', 'PHOENIX',
  // Bosses (Cự Nhân, Hỏa Long) and Thức Tỉnh class skills — not element casts.
  'MARK', 'NAPE', 'COLOSSUS_FALL', 'POP', 'ESLASH', 'WIND_RING', 'SPEAR_DROP', 'ZAP', 'VOLT_ORB', 'BLOOD_BURST', 'HOLY', 'SHATTER', 'SHOCK', 'METEOR', 'SHADOW', 'ICE_ORB', 'FIRE_ORB', 'DOOMSHOT', 'ANVIL', 'AWAKEN', 'BLINK',
  // Shop items and mount skills.
  'BALLISTA', 'HOWL', 'SPIRIT_WOLF', 'CHARGE', 'BULL_STOMP', 'FEATHER', 'MOUNT_FIRE',
  // Special monsters, mythic weapons.
  'ROCK_THROW', 'ROCK_HIT', 'BOMB_DROP', 'WEB', 'COCOON', 'HEAL_PULSE', 'BURROW', 'EMERGE', 'ECHO', 'SOUL_BURST',
  'THORNS', 'UNDYING', 'GRAB', 'TITAN_THROW', 'KICK', 'CHUNK_THROW', 'SHARK_LEAP', 'BRIDGE', 'EORB', 'EBLAST', 'FLYSWORD', 'SWORD_RAIN', 'SEAL', 'SHURI', 'SHURI2', 'SHURI3', 'SHURI_BURST', 'FUMA', 'SHURI_RAIN', 'QUYEN', 'GATE', 'IFRAME', 'PUNCH', 'ESPHERE', 'GIANT_SWORD', 'SKY_SWORD', 'BLOCK', 'AVATAR_STRIKE', 'TD_ORBIT', 'TD_CROSS', 'TD_SWEEP_WARN', 'TD_SWEEP', 'TD_PULL', 'TD_STEAL', 'TD_GROW', 'FIRE_RING', 'SHOCK_RING', 'AXE_SPIN', 'ARROW_RAIN', 'OVERHEAT', 'ICE_FIELD', 'MIMIC_SHOT', 'KING', 'SHIELD_UP', 'LOOT', 'WEB_NET', 'ALLY_WOLF', 'ALLY_SPIDER', 'ALLY_SKELETON', 'ALLY_SOUL', 'TAIJI_MILL', 'TAIJI_LAND', 'KIEP_CLOUD', 'KIEP_ARC', 'KIEP_MARK', 'KIEP_BOLT', 'DARK_BOLT', 'HON_BINH', 'KET_GIOI', 'CROSS_SLASH', 'LIGHT_BEAM']);
export function simulateMatch(
  seed: number,
  difficulties: readonly Difficulty[],
  available?: MinigameId[],
  elements = true,
  noElimination = false,
  disabledGames: readonly string[] = [],
): SimulatedMatch & { casts: number; eliminatedCount: number; points: number[]; winnerPoints: number } {
  const rng = createRng(seed);
  const state = new MatchState();
  state.castleWaves = 5; // the shortest castle (a full match must fit the tick budget)
  state.phase = 'LOBBY';
  state.elementsEnabled = elements;
  state.noElimination = noElimination;
  for (const g of disabledGames) state.disabledGames.push(g);
  const sims = new Map<string, PlayerSim>();
  const npcs = new NPCManager(seed * 7919);
  const specs = NPCManager.planBots(Math.min(MAX_PLAYERS, difficulties.length), difficulties, new Set(), rng);
  specs.forEach((spec, slot) => {
    const { state: ps, sim } = addPlayer(state, sims, { id: spec.id, nickname: spec.nickname, slot, joinOrder: slot + 1, isBot: true, difficulty: spec.difficulty });
    npcs.add(spec, ps, sim);
  });

  let over = false;
  const controller = new MatchController(
    { state, sims, npcs, rng, rttOf: () => 0, onMatchOver: () => { over = true; } },
    available,
  );
  const phasesSeen = new Set<string>();
  controller.begin();
  let ticks = 0;
  let casts = 0;
  let lastEffect = 0;
  while (!over) {
    controller.update(SIM_DT);
    for (const e of state.effects) {
      if (e.id > lastEffect) {
        lastEffect = e.id;
        // Card / combat effects are not element casts (Thủ Thành's Thiên Lôi ultimate also draws bolts).
        if (!NON_CAST.has(e.kind) && !(e.kind === 'BOLT' && state.currentGame === 'CASTLE')) casts++;
      }
    }
    phasesSeen.add(state.phase);
    if (++ticks > MAX_TICKS) throw new Error(`Match did not finish (phase ${state.phase}, round ${state.roundIndex})`);
  }
  const winner = state.players.get(state.winnerId);
  return {
    winnerId: state.winnerId,
    winnerDifficulty: winner?.difficulty ?? '',
    rounds: state.roundIndex,
    games: controller.playedGames,
    ticks,
    phasesSeen,
    casts,
    eliminatedCount: [...state.players.values()].filter((p) => !p.alive).length,
    points: [...state.players.values()].map((p) => p.points),
    winnerPoints: winner?.points ?? -1,
  };
}
