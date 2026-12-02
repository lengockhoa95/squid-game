import type { CardId, ElementId, GameAction, MoveBatch, Phase } from '@sp/shared';
import type { MatchState } from '@sp/shared/schema';

/** Read-only view of a synced player (structurally matches the PlayerState schema). */
export interface NetPlayer {
  readonly id: string;
  readonly nickname: string;
  readonly slot: number;
  readonly isBot: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly alive: boolean;
  readonly roundState: string;
  readonly team: number;
  readonly score: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly yaw: number;
  readonly grounded: boolean;
  readonly lastSeq: number;
  readonly element: string;
  readonly elementReadyAt: number;
  /** Thức Tỉnh class and its R skill timing (Thủ Thành). */
  readonly heroClass: string;
  /** Thú cưỡi being ridden ('' = on foot). */
  readonly mount: string;
  /** Khiên Phép left (Thủ Thành). */
  readonly shield: number;
  readonly skillReady: number;
  readonly skillUntil: number;
  readonly stunUntil: number;
  readonly hasteUntil: number;
  readonly blindUntil: number;
  readonly points: number;
  readonly cards: string;
  readonly cardOffer: string;
  readonly lives: number;
  readonly airJumps: number;
  readonly character: string;
  readonly moveMul: number;
  readonly weapon: string;
  readonly downed: boolean;
  readonly weaponTier: number;
  readonly perks: string;
  readonly kit: string;
}

/** What networked scenes/HUDs need from the session — keeps them SDK-agnostic. */
export interface MatchNetAdapter {
  readonly localId: string;
  getPhase(): Phase;
  /** Live synced state (read-only by convention). Null after leaving. */
  getState(): MatchState | null;
  forEachPlayer(cb: (p: NetPlayer) => void): void;
  /** Fires once per received state patch. Returns an unsubscribe function. */
  onSnapshot(cb: () => void): () => void;
  sendMove(batch: MoveBatch): void;
  sendAction(action: GameAction): void;
  /** Use the chosen element aimed at a ground point (self/auto elements ignore the point). */
  sendCast(x: number, z: number): void;
  pickElement(element: ElementId): void;
  pickCard(card: CardId): void;
  /** Combat games: attack with the weapon in hand. */
  sendAttack(aimYaw: number, aimPitch: number): void;
  /** Thủ Thành: fire the grappling hook toward (yaw, pitch). */
  sendHook(aimYaw: number, aimPitch: number): void;
  /** Thức Tỉnh class skill (R). */
  sendSkill(aimYaw: number, aimPitch: number): void;
  /** Thủ Thành shop / weapon bag. */
  castleBuy(item: string): void;
  /** Sân thử Thủ Thành: a test command (see Castle.handleSandbox on the server). */
  castleSandbox(cmd: string): void;
  castleSwap(slot: number): void;
  castleMount(): void;
  /** Thủ Thành: pick a weapon card between waves. */
  pickPerk(perk: string): void;
  /** Estimated server game time (seconds) now, extrapolated from the last patch. */
  gameTimeNow(): number;
}
