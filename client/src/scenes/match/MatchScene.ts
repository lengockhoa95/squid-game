import * as THREE from 'three';
import { combatFeel } from '../../fx/DamageNumbers.ts';
import { skillAim } from '../../core/CameraManager.ts';
import type { MatchState } from '@sp/shared/schema';
import { MonsterModel, loadMonsters } from '../../minigames/Castle/monsters.ts';
import { dressMount, mountSeat } from '../../minigames/Castle/mountLooks.ts';
import { SwordMount } from '../../minigames/Castle/swordMount.ts';
import { autoFight } from '../../minigames/Castle/autoFight.ts';
import {
  CARDS, CLASSES, AVATAR, CASTLE_ELEMENTS, maxHpFor, HON_BINH_FX, TAIJI_MILL, ULT_TIER, NINJA_TIER, autoReach, fistReach, parseKit, hasAvatar, parsePerks, weaponStats, ELEMENTS, isClassId, INPUT_BATCH, MINIGAMES, isMountId, mountFlies, mountLevelOf, swimming, rayBox, TEAM_ZOMBIE, WEAPONS, characterFor, isWeaponId, parseCards, SLOT_LOOKS, effectStep, isElementId, type Box, type MinigameId, type MoveBatch, type QualityPreset, type StepFn,
} from '@sp/shared';
import type { AimRay, CameraPreset, ClickHit, FrameInput, GameScene, SceneContext } from '../../core/GameScene.ts';
import { ResourceTracker } from '../../core/ResourceTracker.ts';
import type { CharacterBody, Pose } from '../../player/CharacterBody.ts';
import { createCharacterBody } from '../../player/characters.ts';
import { FIXED_DT, PlayerController } from '../../player/PlayerController.ts';
import { ClickMarker } from '../../player/ClickMarker.ts';
import { NameTag } from '../../player/NameTag.ts';
import { audio } from '../../audio/AudioManager.ts';
import { LocalPredictor } from '../../player/LocalPredictor.ts';
import { RemoteInterpolator, createSample } from '../../player/RemoteInterpolator.ts';
import type { MatchNetAdapter, NetPlayer } from '../../network/types.ts';
import { VIEW_LOADERS, type MinigameView, type ViewFrame } from '../../minigames/framework/MinigameView.ts';
import { ElementEffectsView } from '../../elements/ElementEffectsView.ts';
import { GATE_COLOR, openGates } from '../../fx/MysticFx.ts';
import { AfterImages } from '../../fx/AfterImages.ts';
import { debugStore } from '../../store/debug.ts';
import { elementUi } from '../../elements/elementUi.ts';

const MAX_STEPS_PER_FRAME = 6;
/** Other players are drawn this far in the past so there are always two snapshots to blend. */
const RENDER_DELAY_MS = 100;
/** Monster model heights (aiming at their centre). */
/**
 * The riding dragon: its body is tilted (rotation.x) to lie along the ride, which also points its
 * (originally forward-looking) head at the ground and its tail up into the air. Returns a per-frame
 * fix that turns the Neck and Tail1 bones — and so everything beyond them — back by the body's tilt,
 * about the body's own x axis, so the head looks ahead and the tail trails behind.
 */
const DRAGON_LIE = 1.15;
function levelNeck(model: MonsterModel): () => void {
  const body = model.root.children[0];
  const bones: THREE.Object3D[] = [];
  model.root.traverse((o) => {
    if ((o.name === 'Neck' || o.name === 'Tail1') && o.parent) bones.push(o);
  });
  if (!body || bones.length === 0) return () => {};
  const qb = new THREE.Quaternion();
  const qp = new THREE.Quaternion();
  const r = new THREE.Quaternion();
  const tmp = new THREE.Quaternion();
  const axis = new THREE.Vector3(1, 0, 0);
  return () => {
    body.updateMatrixWorld(true);
    body.getWorldQuaternion(qb);
    // R = Qb · Rx(−lie) · Qb⁻¹ (in the world), then each bone's local change = Qp⁻¹ · R · Qp.
    r.setFromAxisAngle(axis, -DRAGON_LIE).premultiply(qb).multiply(tmp.copy(qb).invert());
    for (const bone of bones) {
      bone.parent!.getWorldQuaternion(qp);
      tmp.copy(qp).invert().multiply(r).multiply(qp);
      bone.quaternion.premultiply(tmp);
    }
  };
}

const MONSTER_HEIGHT: Record<string, number> = { SLIME: 0.9, SKELETON: 1.6, BAT: 0.9, ARCHER: 1.6, SHIELD: 1.6, BOMBER: 0.9, DRAGON: 6, MINOTAUR: 4.5, SLIME_KING: 2.8, COLOSSUS: 9,
  WASP: 0.9, SKULL: 1.1, GHOST: 1.6, SPIDER: 1, SPIDERLING: 0.5, THROWER: 3.2, SHAMAN: 1.7, MOLE: 0.9, YETI: 3, TITAN_S: 3.5, TITAN_L: 7.5, WOLF: 1.2, WOLF_ALPHA: 1.75, THIEN_DE: 8.5, MIMIC: 2.2, MIMIC_SHOT: 2.2, MIMIC_L: 4.2, SPIDER_QUEEN: 3.2, WOLF_KING: 3.4, DARK_LORD: 4.2 };
/** How long a character keeps facing its attack direction. */
const FACE_ATTACK_MS = 450;
/** Held / automatic attacks are sent at most this often (ms); the server keeps each weapon's pace. */
const AUTO_MS = 110;
/** Phi Kiếm (Truyền thuyết+): hover this high (m) over the ground. */
const HOVER = 0.45;
/** Live particles allowed per quality (Thấp / Vừa / Cao). */
function particleBudget(p: QualityPreset): number {
  return !p.shadows ? 300 : p.antialias ? 800 : 550;
}
/** Pháp Tướng: size of the giant double, its colour by element (class colour wins). */
const AVATAR_SCALE = 4;
/** How much bigger / higher a player's attack effects are drawn inside Pháp Tướng. */
const AVATAR_FX = 2.8;
const AVATAR_COLOR: Record<string, string> = {
  EARTH: '#e0b88a', WATER: '#6ab8ff', THUNDER: '#fff27a', WIND: '#9bffc8', FIRE: '#ff9a4f', SWAP: '#e0a0ff', CLONE: '#9bffc8', BLINK: '#b8a0ff', DARK: '#a07aff',
};

interface Actor {
  model: CharacterBody;
  interp: RemoteInterpolator;
  generation: number;
  /** Nickname above the head (none for the local player). */
  tag: NameTag | null;
  /** Character model currently shown. */
  character: string;
  /** Last seen mid-air jump count (a rise = play a flip). */
  airJumps: number;
}

/**
 * The 3D side of a match. Loads the current minigame's view on demand, renders every player
 * (local one predicted when it can move, everyone else interpolated), handles spectating and
 * turns clicks/keys into game actions. All outcomes come from the server.
 */
class MatchScene implements GameScene {
  readonly root = new THREE.Scene();
  private readonly ctx: SceneContext;
  private readonly net: MatchNetAdapter;
  private readonly resources = new ResourceTracker();
  private readonly marker: ClickMarker;
  private readonly predictor = new LocalPredictor();
  private readonly actors = new Map<string, Actor>();
  /** Hồn Binh: when each player's boss ghost may come again (game time, from its flashes). */
  private readonly honAt = new Map<string, number>();
  private readonly facing = new Map<string, { yaw: number; until: number }>();
  private readonly cameraTarget = new THREE.Vector3();
  private readonly sample = createSample();
  private readonly batch: MoveBatch = { s: 0, i: [] };
  private readonly unsubscribe: () => void;
  private readonly participants = new Set<string>();
  private view: MinigameView | null = null;
  private viewRoot: THREE.Group | null = null;
  private viewResources: ResourceTracker | null = null;
  private viewGame = '';
  private viewToken = 0;
  private pendingPreset: CameraPreset | null = null;
  private local: PlayerController | null = null;
  /** Step used for the local prediction: the game's step wrapped with element effects. */
  private localStep: StepFn | null = null;
  private readonly effects: ElementEffectsView;
  private readonly auraCache = new Map<string, string>();
  private lastCastAt = 0;
  private localAirJumps = 0;
  private seqInitialized = false;
  private generation = 0;
  private accumulator = 0;
  private stepTime = 0;
  private spectateIndex = 0;
  private lastPhase = '';
  private frame: ViewFrame | null = null;

  constructor(ctx: SceneContext, net: MatchNetAdapter) {
    this.ctx = ctx;
    this.net = net;
    this.root.background = new THREE.Color(0x10131f);
    this.marker = new ClickMarker(this.resources);
    this.root.add(this.marker.mesh);
    this.effects = new ElementEffectsView(ctx.materials);
    this.effects.localId = net.localId;
    // Pháp Tướng: a player's attacks are drawn from the giant around them.
    this.effects.giant = (id) => (this.avatars.has(id) ? AVATAR_FX : 1);
    this.effects.fx.budget = particleBudget(ctx.quality);
    // Attacks: play the swing/shot animation on whoever attacked.
    this.effects.onNewEffect = (e) => {
      if (e.kind === 'FLYSWORD') this.actors.get(e.owner)?.model.fanFire?.(Math.round(e.y1));
      if (e.kind === 'EORB') this.actors.get(e.owner)?.model.orbFire?.();
      if (e.kind === 'TAIJI_MILL') this.actors.get(e.owner)?.model.orbsAway?.(e.y1 + TAIJI_MILL.hold + 0.3);
      if (e.kind === 'HON_BINH') this.honAt.set(e.owner, (this.net.getState()?.gameTime ?? 0) + HON_BINH_FX.cooldown);
      if (e.owner) this.actors.get(e.owner)?.model.backEvent?.(e.kind);
      if (e.kind === 'KING') this.actors.get(e.owner)?.model.copyFire?.(e.y2);
      if (e.kind !== 'SLASH' && e.kind !== 'SHOT' && e.kind !== 'EORB' && e.kind !== 'FLYSWORD' && e.kind !== 'SEAL' && e.kind !== 'SHURI' && e.kind !== 'PUNCH' && !(e.kind === 'QUYEN' && e.y1 >= 8)) return;
      const ranged = e.kind !== 'SLASH' && e.kind !== 'PUNCH' && e.kind !== 'QUYEN';
      this.actors.get(e.owner)?.model.attack(ranged);
      this.avatars.get(e.owner)?.body.attack(ranged); // the giant double swings too
      if (e.owner !== this.net.localId) this.faceToward(e.owner, Math.atan2(e.x2 - e.x, e.z2 - e.z));
    };
    this.root.add(this.effects.root);
    this.unsubscribe = net.onSnapshot(() => this.onSnapshot(performance.now()));
    this.onSnapshot(performance.now());
  }

  update(dt: number, input: Readonly<FrameInput>): void {
    const state = this.net.getState();
    if (!state) return;
    const gameTime = this.net.gameTimeNow();
    const local = this.local;

    if (local && this.view?.step) {
      if (this.accumulator === 0) this.stepTime = gameTime;
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        local.fixedUpdate(input.keyDirX, input.keyDirZ, this.stepTime);
        this.queueInput(this.predictor.record(local.lastIntent, this.stepTime), local);
        this.stepTime += FIXED_DT;
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
      // Keep the prediction clock close to the server's estimate.
      if (Math.abs(this.stepTime - gameTime) > 0.25) this.stepTime = gameTime;
      local.renderUpdate(this.accumulator / FIXED_DT, dt);
      const airJumps = local.state.airJumps ?? 0;
      if (airJumps > this.localAirJumps) local.model.flip();
      this.localAirJumps = airJumps;
      if (!local.isClickMoving) this.marker.hide();
    } else {
      this.accumulator = 0;
      this.marker.hide();
    }
    this.marker.update(dt);

    const renderTime = performance.now() - RENDER_DELAY_MS;
    for (const [id, a] of this.actors) {
      if (id === this.net.localId && local) continue;
      if (!a.interp.sample(renderTime, this.sample)) continue;
      a.model.group.position.set(this.sample.x, this.sample.y, this.sample.z);
      a.model.group.rotation.y = this.sample.yaw;
      a.model.animate(dt, this.sample.speed, this.sample.grounded);
    }

    this.moveLooks(state, dt);
    this.debugLine(state, dt);
    this.effects.update(dt, state, gameTime, (id) => {
      const a = this.actors.get(id);
      return a && a.model.group.visible ? a.model.group.position : null;
    });
    // Attack facing overrides the movement facing for a moment.
    const nowMs = performance.now();
    for (const [id, f] of this.facing) {
      const a = this.actors.get(id);
      if (!a || nowMs > f.until) {
        this.facing.delete(id);
        continue;
      }
      a.model.group.rotation.y = f.yaw;
    }
    this.updateMounts(dt, state);
    this.updateAvatars(dt, state);
    this.updateSwimmers(state);
    this.autoAttack();
    this.updateCameraTarget();
    if (this.view) {
      this.frame ??= { gameTime, state, focus: this.cameraTarget, localId: this.net.localId };
      this.frame.gameTime = gameTime;
      this.frame.state = state;
      this.view.update(dt, this.frame);
    }
  }

  wantsPointerLock(): boolean {
    if (this.net.getPhase() !== 'ROUND_PLAYING' || !this.view?.step) return false;
    // Thủ Thành break: free the mouse to click weapon cards / elements.
    const castle = this.net.getState()?.castle;
    if (castle && castle.breakUntil > 0) return false;
    const me = this.localPlayer();
    return !!me && me.alive && me.roundState === 'ACTIVE';
  }

  getCameraTarget(): Readonly<THREE.Vector3> {
    return this.cameraTarget;
  }

  getAutoAlignYaw(): number | null {
    // Keyboard movement: the camera drifts back behind the character while it runs.
    const s = this.local?.state;
    return s && s.vx * s.vx + s.vz * s.vz > 4 ? s.yaw : null;
  }

  getClickTargets(): readonly THREE.Object3D[] {
    return this.view?.clickTargets ?? [];
  }

  takeCameraPreset(): CameraPreset | null {
    const p = this.pendingPreset;
    this.pendingPreset = null;
    return p;
  }

  onGroundClick(hit: ClickHit): void {
    const me = this.localPlayer();
    if (!me || !me.alive) {
      this.spectateIndex++; // spectators click to watch the next player
      return;
    }
    if (elementUi.get().aiming) {
      elementUi.set({ aiming: false });
      this.castAt(hit);
      return;
    }
    if (this.net.getPhase() !== 'ROUND_PLAYING' || !this.view || !this.frame) return;
    // Movement games: walking is keyboard-only, a left click uses the element at that point.
    if (this.view.step) {
      this.castAt(hit);
      return;
    }
    const action = this.view.actionForClick(hit, this.frame);
    if (action) this.net.sendAction(action);
  }

  onKeyPress(code: string): void {
    if (this.net.getPhase() !== 'ROUND_PLAYING' || !this.view || !this.frame) return;
    if (code === 'KeyC' && this.combatAim()) {
      this.local?.requestDown(); // flying mount: go down a level
      return;
    }
    if (code === 'KeyG' && this.combatAim()) {
      this.net.castleMount(); // get on / off the mount
      return;
    }
    if (code === 'KeyV' && this.combatAim()) {
      autoFight.toggle();
      return;
    }
    if (code === 'Space' && this.local) return; // jump handled by onJump
    const action = this.view.actionForKey(code, this.frame);
    if (action) this.net.sendAction(action);
  }

  onCastAt(hit: ClickHit | null): void {
    this.castAt(hit);
  }

  cameraBlockers(): readonly Box[] {
    return this.view?.aimBoxes ?? [];
  }

  combatAim(): boolean {
    const game = this.net.getState()?.currentGame as MinigameId | undefined;
    return !!game && MINIGAMES[game]?.combat === true && this.net.getPhase() === 'ROUND_PLAYING';
  }

  onAttack(ray: AimRay): void {
    const me = this.localPlayer();
    if (!me || !me.alive || me.roundState !== 'ACTIVE' || !this.combatAim()) return;
    if (elementUi.get().aiming) {
      // Element button armed: this click uses the element instead.
      elementUi.set({ aiming: false });
      const t = ray.dy < -1e-3 ? -ray.oy / ray.dy : 20;
      this.castAt({ x: ray.ox + ray.dx * t, y: 0, z: ray.oz + ray.dz * t, object: this.root, instanceId: undefined });
      return;
    }
    const aim = this.aimFrom(ray, 1.0, true);
    if (!aim) return;
    this.faceToward(this.net.localId, aim.yaw); // turn at once, the server confirms with the slash/shot
    combatFeel.lastAttack = performance.now();
    this.net.sendAttack(aim.yaw, aim.pitch);
  }

  /**
   * Pháp Tướng: a giant, glowing, see-through double of the player (in the gold armour, holding the
   * same weapon) stands behind them while they have a top-tier weapon and Giáp Vàng.
   */
  private readonly avatars = new Map<string, { key: string; body: CharacterBody; mat: THREE.MeshLambertMaterial; x: number; z: number; t: number }>();

  private updateAvatars(dt: number, state: MatchState): void {
    const castle = state.currentGame === 'CASTLE';
    for (const [id, a] of this.actors) {
      const p = state.players.get(id);
      const kit = parseKit(p?.kit ?? '');
      const on = castle && !!p && isWeaponId(p.weapon) && p.weapon !== 'FIST' && hasAvatar(p.weaponTier, kit.armor, kit.lost) && a.model.group.visible && !p.downed;
      a.model.setWheel?.(!on); // the Pháp Tướng shows the Thái Cực: none behind the person inside
      let av = this.avatars.get(id);
      const color = p ? (isClassId(p.heroClass) ? CLASSES[p.heroClass].color : AVATAR_COLOR[p.element] ?? '#ffe9a0') : '#ffe9a0';
      const key = on && p ? `${a.character}|${p.weapon}|${p.weaponTier}|${color}` : '';
      if (av && av.key !== key) {
        av.body.dispose();
        av.mat.dispose();
        this.avatars.delete(id);
        av = undefined;
      }
      if (!on || !p) continue;
      if (!av) {
        const body = createCharacterBody(this.ctx.materials, p.slot, a.character);
        body.setWeapon(WEAPONS[p.weapon as keyof typeof WEAPONS].model, p.weaponTier);
        body.setGear?.(3, '');
        body.setOrbElement?.(p.element); // the same orbs as the person inside
        body.setWheel?.(true, 0.55); // …and the Thái Cực behind the giant, see-through like Thiên Đế's
        // Solid-looking glowing gold in the class / element colour, like Thiên Đế (still see-through).
        const tint = new THREE.Color(color);
        const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0xffe9a0).lerp(tint, 0.35), emissive: tint, emissiveIntensity: 0.55, transparent: true, opacity: 0.5, depthWrite: false });
        body.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && !m.userData.keepLook) { // (the Thái Cực keeps its own look)
            m.material = mat;
            m.castShadow = false;
          }
          // Name tags and glints are hidden on the giant, but not the ring of orbs (like the person inside).
          if ((o as THREE.Sprite).isSprite) {
            let inOrbs = false;
            for (let q: THREE.Object3D | null = o.parent; q; q = q.parent) if (q.name === 'orbholder') inOrbs = true;
            if (!inOrbs) o.visible = false;
          }
        });
        body.group.scale.multiplyScalar(AVATAR_SCALE);
        this.root.add(body.group);
        av = { key, body, mat, x: a.model.group.position.x, z: a.model.group.position.z, t: 0 };
        this.avatars.set(id, av);
      }
      const g = a.model.group;
      const yaw = g.rotation.y;
      av.t += dt;
      const speed = Math.hypot(g.position.x - av.x, g.position.z - av.z) / Math.max(dt, 1e-3);
      av.x = g.position.x;
      av.z = g.position.z;
      // Around you: you stand inside the giant (it moves and fights for you), swaying gently.
      av.body.group.position.set(g.position.x, g.position.y + Math.sin(av.t * 1.5) * 0.08, g.position.z);
      av.body.group.rotation.y = yaw;
      av.body.animate(dt, Math.min(speed, 3), true);
      // Your own giant is fainter: you look through it at the fight (others' a bit stronger).
      // Your own a little fainter so you can still see the fight through it.
      av.mat.opacity = (id === this.net.localId ? 0.38 : 0.6) + Math.sin(av.t * 2.2) * 0.04;
    }
    for (const [id, av] of this.avatars) {
      if (this.actors.has(id)) continue;
      av.body.dispose();
      av.mat.dispose();
      this.avatars.delete(id);
    }
  }

  /** Thủ Thành moat: swimmers sink to the chest and leave ripples. */
  private updateSwimmers(state: MatchState): void {
    const castle = state.castle;
    if (!castle || state.currentGame !== 'CASTLE') return;
    const up = [0, 1, 2, 3].map((i) => (castle.bridges[i] === '1' ? 1 : 0));
    for (const [id, a] of this.actors) {
      const p = state.players.get(id);
      const g = a.model.group;
      if (!p || isMountId(p.mount) || !swimming(g.position.x, g.position.y, g.position.z, up)) continue;
      g.position.y -= 0.85 - Math.sin(performance.now() / 300 + g.position.x) * 0.06;
      if (Math.random() < 0.08) this.effects.fx.decal('circle_01', 0xdff4ff, { x: g.position.x, y: 0.08, z: g.position.z }, 0, 0, 0.4, 1.6, 0.8, true, 0.6);
    }
  }

  /** Hold to attack: repeat at most every AUTO_MS (the server keeps the weapon's own pace). */
  private nextAuto = 0;
  private hoverT = 0;
  /** Bát Môn from the sixth gate: afterimages behind a fast runner. */
  private afterimages: AfterImages | null = null;
  private debugT = 0;
  private readonly hovered = new Map<string, { y: number; off: number }>();

  onAttackHeld(ray: AimRay): void {
    const now = performance.now();
    if (now < this.nextAuto || elementUi.get().aiming) return;
    this.nextAuto = now + AUTO_MS;
    this.onAttack(ray);
  }

  /** Tự Đánh: hit the nearest monster within the weapon's reach. */
  private autoAttack(): void {
    if (!autoFight.on || !this.combatAim()) return;
    const now = performance.now();
    if (now < this.nextAuto) return;
    const state = this.net.getState();
    const me = this.localPlayer();
    const pos = this.actors.get(this.net.localId)?.model.group.position;
    if (!state?.castle || !me || !pos || !me.alive || me.downed || me.roundState !== 'ACTIVE') return;
    const weapon = isWeaponId(me.weapon) ? me.weapon : 'FIST';
    const reach = autoReach(weapon, me.weaponTier, weaponStats(weapon, me.weaponTier, parsePerks(me.perks)).range, openGates.get(this.net.localId) ?? 0);
    const chest = pos.y + 1;
    // Bát Môn's giant fist flies along the aim (up and down too): judge targets in 3D, and aim at flyers and giants.
    const gateNow = openGates.get(this.net.localId) ?? 0;
    const fistWeapon = weapon === 'BATMON' && fistReach(gateNow, me.weaponTier) > 0;
    let best: { yaw: number; pitch: number } | null = null;
    let bestD = Infinity;
    state.castle.monsters.forEach((m) => {
      if (m.state === 'DIE' || m.state === 'BURROW') return;
      const dx = m.x - pos.x;
      const dz = m.z - pos.z;
      const flat = Math.hypot(dx, dz);
      const r = m.kind === 'COLOSSUS' ? 2.2 : m.kind === 'TITAN_L' ? 1.7 : m.kind === 'TITAN_S' ? 0.9 : m.kind === 'DRAGON' ? 3 : m.kind === 'SPIDER_QUEEN' ? 2 : m.kind === 'WOLF_KING' ? 1.6 : m.kind === 'DARK_LORD' ? 1.2 : m.kind === 'THIEN_DE' ? 1.8 : m.kind === 'THIEN_KIEP' ? 1.1 : m.kind === 'MINOTAUR' || m.kind === 'SLIME_KING' ? 1.5 : 0.5;
      const height = MONSTER_HEIGHT[m.kind] ?? 1.4;
      let cy = m.kind === 'COLOSSUS' || m.kind === 'TITAN_L' ? m.y + (MONSTER_HEIGHT[m.kind] ?? 9) * 0.5 : m.y + height / 2;
      // A very tall body (giants, Thiên Đế): the fist line only has to pass through it — aim level with the chest, not at its far-away middle.
      if (fistWeapon && height > 6) cy = Math.max(m.y + 0.5, Math.min(m.y + height - 0.3, chest));
      const dist = fistWeapon ? Math.hypot(flat, cy - chest) : flat;
      if (dist - r > reach || dist >= bestD) return;
      if (!WEAPONS[weapon].ranged && !fistWeapon && Math.abs(cy - chest) > 3.5 && m.kind !== 'COLOSSUS') return; // melee can't reach a flyer
      bestD = dist;
      best = { yaw: Math.atan2(dx, dz), pitch: Math.atan2(cy - chest, Math.max(flat, 0.3)) };
    });
    if (!best) return;
    const aim: { yaw: number; pitch: number } = best;
    this.nextAuto = now + AUTO_MS;
    this.faceToward(this.net.localId, aim.yaw);
    combatFeel.lastAttack = now;
    this.net.sendAttack(aim.yaw, aim.pitch);
  }

  onHook(ray: AimRay): void {
    const me = this.localPlayer();
    if (!me || !me.alive || me.roundState !== 'ACTIVE' || me.downed || !this.combatAim()) return;
    const aim = this.aimFrom(ray, 1.2, false);
    if (aim) this.net.sendHook(aim.yaw, aim.pitch);
  }

  /** Thần Xạ holds R to aim (zoomed in); every other class fires on the key press. */
  private skillAiming = false;

  onSkill(ray: AimRay, phase: 'down' | 'up' | 'tap'): void {
    const me = this.localPlayer();
    if (!me || !me.alive || me.roundState !== 'ACTIVE' || me.downed || !this.combatAim() || me.heroClass === '') return;
    const held = me.heroClass === 'DEADEYE';
    if (held && phase === 'down') {
      if (this.net.getState()!.gameTime < me.skillReady) return;
      this.skillAiming = true;
      skillAim.zoom = true;
      return;
    }
    if (phase === 'up' && !(held && this.skillAiming)) return;
    if (phase === 'down' && held) return;
    this.skillAiming = false;
    skillAim.zoom = false;
    const aim = this.aimFrom(ray, 1.0, true);
    if (!aim) return;
    this.faceToward(this.net.localId, aim.yaw);
    combatFeel.lastAttack = performance.now();
    this.net.sendSkill(aim.yaw, aim.pitch);
  }

  /**
   * Third-person aiming: find what the camera ray points at (a monster, a wall, the ground or far
   * away) and return the yaw / pitch from the character's chest to that point.
   */
  private aimFrom(ray: AimRay, chest: number, monsters: boolean): { yaw: number; pitch: number } | null {
    const pos = this.actors.get(this.net.localId)?.model.group.position;
    if (!pos) return null;
    const camDist = Math.hypot(pos.x - ray.ox, pos.y + chest - ray.oy, pos.z - ray.oz);
    let best = camDist + 30;
    const castle = this.net.getState()?.castle;
    if (monsters && castle) {
      castle.monsters.forEach((m) => {
        if (m.state === 'DIE') return;
        const scale = m.elite === 'GIANT' ? 1.8 : m.elite ? 1.35 : 1;
        let cy = m.y + ((MONSTER_HEIGHT[m.kind] ?? 1.4) * scale) / 2;
        if (m.kind === 'COLOSSUS' || m.kind === 'TITAN_L' || m.kind === 'THIEN_DE') {
          // Tall body: aim at the point of its axis nearest the camera ray (legs … nape).
          const h2 = ray.dx * ray.dx + ray.dz * ray.dz;
          const along = h2 > 1e-6 ? ((m.x - ray.ox) * ray.dx + (m.z - ray.oz) * ray.dz) / h2 : 0;
          cy = Math.max(m.y + 0.5, Math.min(m.y + (MONSTER_HEIGHT[m.kind] ?? 9) * scale - 0.2, ray.oy + ray.dy * along));
        }
        const vx = m.x - ray.ox;
        const vy = cy - ray.oy;
        const vz = m.z - ray.oz;
        const t = vx * ray.dx + vy * ray.dy + vz * ray.dz;
        if (t < camDist * 0.6 || t >= best) return;
        const perp = Math.hypot(vx - ray.dx * t, vy - ray.dy * t, vz - ray.dz * t);
        if (perp < 0.8 * scale + (m.kind === 'COLOSSUS' || m.kind === 'TITAN_L' ? 2 : m.kind === 'TITAN_S' ? 1 : m.kind === 'DRAGON' ? 2.6 : m.kind === 'MINOTAUR' || m.kind === 'SLIME_KING' ? 1.5 : 0.3)) best = t;
      });
    }
    for (const b of this.view?.aimBoxes ?? []) {
      const t = rayBox(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, b);
      if (t !== null && t > camDist * 0.8 && t < best) best = t + 0.05;
    }
    if (ray.dy < -1e-3) {
      const t = -ray.oy / ray.dy;
      if (t > camDist * 0.8 && t < best) best = t;
    }
    const tx = ray.ox + ray.dx * best;
    const ty = ray.oy + ray.dy * best;
    const tz = ray.oz + ray.dz * best;
    const hx = tx - pos.x;
    const hz = tz - pos.z;
    return { yaw: Math.atan2(hx, hz), pitch: Math.atan2(ty - (pos.y + chest), Math.hypot(hx, hz) || 1e-3) };
  }

  /** Thú cưỡi: a mount model under each rider (rider lifted onto its back); its look follows its level. */
  private readonly mounts = new Map<string, { kind: string; level: number; model: MonsterModel | SwordMount; x: number; z: number }>();

  private updateMounts(dt: number, state: MatchState): void {
    for (const [id, a] of this.actors) {
      const p = state.players.get(id);
      const kind = p?.mount ?? '';
      const level = p ? Math.max(1, mountLevelOf(p.mounts, kind)) : 1;
      let m = this.mounts.get(id);
      if (m && (m.kind !== kind || m.level !== level)) {
        m.model.dispose();
        this.mounts.delete(id);
        m = undefined;
      }
      if (!isMountId(kind)) continue;
      if (!m) {
        void loadMonsters();
        const model = kind === 'SWORD' ? new SwordMount(level) : new MonsterModel(kind, this.mountFallback ??= this.ctx.materials.lambert(0x8a6a48), this.ctx.materials, { mount: true });
        if (kind === 'DRAGON') {
          // Lie the (upright) flying dragon down so there is a back to sit on.
          model.root.scale.setScalar(0.42); // the boss model is 6 m: the mount is a small dragon
          const body = model.root.children[0];
          if (body) {
            body.rotation.x = DRAGON_LIE;
            body.position.set(0, 1.83, -2); // (1.1, -1.2) at the old 0.7 scale
          }
        }
        if (model instanceof MonsterModel) dressMount(model, kind, level);
        if (kind === 'DRAGON' && model instanceof MonsterModel) {
          // Lying the dragon down (above) also pitched its head down into the ground: after every animation
          // step turn the neck back up so the head looks forward while the body lies along the ride.
          const fix = levelNeck(model);
          const prev = model.onUpdate;
          model.onUpdate = (d) => {
            prev?.(d);
            fix();
          };
        }
        this.root.add(model.root);
        m = { kind, level, model, x: a.model.group.position.x, z: a.model.group.position.z };
        this.mounts.set(id, m);
      }
      const g = a.model.group;
      const speed = Math.hypot(g.position.x - m.x, g.position.z - m.z) / Math.max(dt, 1e-3);
      m.x = g.position.x;
      m.z = g.position.z;
      m.model.root.position.copy(g.position);
      m.model.root.rotation.y = g.rotation.y;
      m.model.play(mountFlies(kind) ? 'move' : speed > 0.8 ? 'move' : 'idle');
      m.model.update(dt * ((kind === 'WOLF' || kind === 'BULL') && speed > 0.8 ? 1.6 : 1));
      g.position.y += mountSeat(kind, level);
    }
    for (const [id, m] of this.mounts) {
      if (this.actors.has(id)) continue;
      m.model.dispose();
      this.mounts.delete(id);
    }
  }

  private mountFallback: THREE.Material | null = null;


  /** Khiên Phép: a soft bubble around players who still have a shield. */
  private readonly shieldGeo = new THREE.SphereGeometry(1.15, 20, 14);
  private readonly shieldMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.22, depthWrite: false });
  private readonly shields = new Map<string, THREE.Mesh>();

  private updateShield(p: NetPlayer, actor: Actor): void {
    let bubble = this.shields.get(p.id);
    if ((p.shield ?? 0) <= 0) {
      if (bubble) bubble.visible = false;
      return;
    }
    if (!bubble || bubble.parent !== actor.model.group) {
      bubble?.removeFromParent();
      bubble = new THREE.Mesh(this.shieldGeo, this.shieldMat);
      bubble.position.y = 0.85;
      actor.model.group.add(bubble);
      this.shields.set(p.id, bubble);
    }
    bubble.visible = true;
    bubble.scale.setScalar(1 + Math.sin(performance.now() / 180) * 0.03);
  }

  /** Show a character facing its attack direction for a moment (attacks can go any way). */
  private faceToward(id: string, yaw: number): void {
    this.facing.set(id, { yaw, until: performance.now() + FACE_ATTACK_MS });
  }

  onStop(): void {
    if (elementUi.get().aiming) {
      elementUi.set({ aiming: false }); // right click cancels aiming instead of stopping
      return;
    }
    this.local?.stop();
    this.marker.hide();
  }

  onJump(): void {
    if (this.local) this.local.requestJump();
    else if (this.net.getPhase() === 'ROUND_PLAYING' && this.view && this.frame) {
      const action = this.view.actionForKey('Space', this.frame);
      if (action) this.net.sendAction(action);
    }
  }

  applyQuality(p: QualityPreset): void {
    this.view?.applyQuality(p);
    this.effects.fx.budget = particleBudget(p);
  }

  entityCount(): number {
    let visible = 0;
    for (const a of this.actors.values()) if (a.model.group.visible) visible++;
    return visible + (this.view?.clickTargets.length ?? 0);
  }

  dispose(): void {
    this.afterimages?.dispose();
    this.afterimages = null;
    for (const av of this.avatars.values()) {
      av.body.dispose();
      av.mat.dispose();
    }
    this.avatars.clear();
    this.shieldGeo.dispose();
    this.shieldMat.dispose();
    this.unsubscribe();
    elementUi.set({ aiming: false });
    this.effects.dispose();
    this.viewToken++;
    this.disposeView();
    for (const a of this.actors.values()) {
      a.tag?.dispose();
      a.model.dispose();
    }
    this.actors.clear();
    this.resources.dispose();
    this.root.clear();
  }

  /** Phi Kiếm (Truyền thuyết+) hovers you a little off the ground; weapon run / jump effects. */
  private moveLooks(state: MatchState, dt: number): void {
    if (!state.castle) return;
    this.hoverT += dt;
    this.afterimages ??= new AfterImages(this.root);
    this.afterimages.step(dt);
    for (const [id, a] of this.actors) {
      const p = state.players.get(id);
      if (!p || !a.model.group.visible || p.downed) continue;
      const pos = a.model.group.position;
      // (Undo last frame's lift if the position was not set again since.)
      const was = this.hovered.get(id);
      if (was && pos.y === was.y) pos.y -= was.off;
      const off = p.weapon === 'FLYSWORD' && p.weaponTier >= ULT_TIER && !p.mount ? HOVER + Math.sin(this.hoverT * 2.5) * 0.06 : 0;
      pos.y += off;
      this.hovered.set(id, { y: pos.y, off });
      const airJumps = id === this.net.localId && this.local ? (this.local.state.airJumps ?? 0) : p.airJumps;
      this.effects.moveFx.step(id, pos, dt, p.weapon, p.weaponTier, openGates.get(id) ?? 0, airJumps, !!p.mount);
      this.effects.gateFists(id, pos, a.model.group.rotation.y, p.weapon === 'BATMON' && p.weaponTier >= ULT_TIER && !p.mount);
      // From the sixth gate, running fast leaves four afterimages (red at Tử môn).
      const gate = openGates.get(id) ?? 0;
      const pace = Math.hypot(p.vx, p.vz);
      this.afterimages.update(id, pos, a.model.group.rotation.y, pace, p.weapon === 'BATMON' && gate >= 6 && !p.mount && pace > 5, GATE_COLOR[Math.min(8, Math.max(2, gate))]!, dt, () => createCharacterBody(this.ctx.materials, p.slot, a.character));
    }
    this.afterimages.forget((id) => this.actors.has(id));
  }

  /** F3: live particles / effects / monsters, twice a second while the overlay is open. */
  private debugLine(state: MatchState, dt: number): void {
    this.debugT -= dt;
    if (this.debugT > 0 || !debugStore.get().visible) return;
    this.debugT = 0.5;
    const fx = this.effects.fx;
    const monsters = state.castle?.monsters.length ?? 0;
    debugStore.set({ extra: `Hạt ${fx.puffCount} · Hiệu ứng ${fx.busy} · Quái ${monsters}` });
  }

  private localPlayer(): NetPlayer | null {
    let me: NetPlayer | null = null;
    this.net.forEachPlayer((p) => {
      if (p.id === this.net.localId) me = p;
    });
    return me;
  }

  /** Colour of the first awakened (level 3) card, '' when none. Cached per cards string. */
  private awakenColor(cards: string): string {
    let c = this.auraCache.get(cards);
    if (c === undefined) {
      const levels = parseCards(cards);
      const id = (Object.keys(levels) as Array<keyof typeof levels>).find((k) => levels[k] === 3);
      c = id ? CARDS[id].color : '';
      this.auraCache.set(cards, c);
    }
    return c;
  }

  /** Other active players as static obstacles for the local prediction (the server resolves real pushes). */
  private syncBodies(): void {
    const bodies = this.effects.field.bodies;
    let n = 0;
    this.net.forEachPlayer((p) => {
      if (p.id === this.net.localId || !p.alive || p.roundState !== 'ACTIVE' || !this.participants.has(p.id)) return;
      const b = bodies[n] ?? (bodies[n] = { x: 0, y: 0, z: 0 });
      b.x = p.x;
      b.y = p.y;
      b.z = p.z;
      n++;
    });
    bodies.length = n;
  }

  /** Use the local player's element. Point elements in movement games need a ground point. */
  private castAt(hit: ClickHit | null): void {
    const me = this.localPlayer();
    if (!me || !me.alive || me.roundState !== 'ACTIVE' || this.net.getPhase() !== 'ROUND_PLAYING') return;
    if (!isElementId(me.element)) return;
    // Do not spam the server: skip while cooling down / stunned, and at most a few clicks per second.
    const now = performance.now();
    const t = this.net.gameTimeNow();
    if (now - this.lastCastAt < 250 || t < me.elementReadyAt - 0.05 || t < me.stunUntil) return;
    this.lastCastAt = now;
    // Thủ Thành: every element takes the aim point (the "self" ones use it as their direction).
    const castle = this.net.getState()?.currentGame === 'CASTLE';
    const pointAim = (castle || ELEMENTS[me.element].aim === 'point') && this.view?.step != null;
    if (pointAim && !hit) {
      if (!castle) return;
      // Aiming at the sky: straight ahead.
      this.net.sendCast(me.x + Math.sin(me.yaw) * 6, me.z + Math.cos(me.yaw) * 6);
      return;
    }
    this.net.sendCast(pointAim && hit ? hit.x : 0, pointAim && hit ? hit.z : 0);
  }

  private updateCameraTarget(): void {
    const focus = this.view?.cameraFocus();
    if (focus) {
      this.cameraTarget.copy(focus);
      return;
    }
    const me = this.actors.get(this.net.localId);
    const meState = this.localPlayer();
    if (me && meState?.alive) {
      this.cameraTarget.copy(me.model.group.position);
      return;
    }
    // Spectator: follow one of the remaining players.
    const alive: Actor[] = [];
    this.net.forEachPlayer((p) => {
      const a = this.actors.get(p.id);
      if (p.alive && a && p.id !== this.net.localId) alive.push(a);
    });
    const target = alive.length > 0 ? alive[this.spectateIndex % alive.length] : me;
    if (target) this.cameraTarget.copy(target.model.group.position);
  }

  private queueInput(seq: number, local: PlayerController): void {
    const intent = local.lastIntent;
    if (this.batch.i.length === 0) this.batch.s = seq;
    this.batch.i.push(intent.dirX, intent.dirZ, intent.jump ? 1 : intent.down ? 2 : 0);
    if (this.batch.i.length >= INPUT_BATCH * 3) {
      this.net.sendMove(this.batch); // serialized synchronously, safe to reuse afterwards
      this.batch.i.length = 0;
    }
  }

  private onSnapshot(now: number): void {
    const state = this.net.getState();
    if (!state) return;
    const phase = this.net.getPhase();
    if (state.currentGame && state.currentGame !== this.viewGame) void this.loadView(state.currentGame as MinigameId);
    this.effects.syncField(state);
    this.syncBodies();
    if (phase === 'ROUND_INTRO' && this.lastPhase !== 'ROUND_INTRO') {
      this.participants.clear();
      state.players.forEach((p) => {
        if (p.alive) this.participants.add(p.id);
      });
    }
    this.lastPhase = phase;
    if (this.participants.size === 0) state.players.forEach((p) => p.alive && this.participants.add(p.id));

    const gen = ++this.generation;
    const winnerId = state.winnerId;
    this.net.forEachPlayer((p) => {
      const actor = this.ensureActor(p, gen);
      actor.model.group.visible = this.participants.has(p.id);
      const pose: Pose =
        p.roundState === 'OUT' || p.downed ? 'fallen' : p.roundState === 'FINISHED' || (phase === 'MATCH_END' && p.id === winnerId) ? 'cheer' : 'normal';
      // On a mount: sit (not stand) on its back.
      // (On the flying sword you stand.)
      actor.model.setPose(pose === 'normal' && isMountId(p.mount) && p.mount !== 'SWORD' ? 'ride' : pose);
      // A good enough weapon (Huyền thoại+): the ninja run.
      actor.model.setNinja?.(!p.mount && !!state.castle && p.weaponTier >= NINJA_TIER);
      this.updateShield(p, actor);
      // Somersault on the mid-air jump (the local player flips from its own prediction instead).
      if (p.airJumps > actor.airJumps && !(p.id === this.net.localId && this.local)) actor.model.flip();
      actor.airJumps = p.airJumps;
      actor.model.setElement(p.element);
      // Thức Tỉnh: the class colour glows under you; Huyết Ma Hóa makes you bigger.
      actor.model.setAura(isClassId(p.heroClass) ? CLASSES[p.heroClass].color : this.awakenColor(p.cards));
      const giant = p.heroClass === 'BLOOD_FIEND' && (state.gameTime ?? 0) < p.skillUntil ? 1.35 : 1;
      const sc = actor.model.group.scale;
      if (Math.abs(sc.x - giant) > 0.01) sc.setScalar(sc.x + (giant - sc.x) * 0.2);
      actor.model.setWeapon(isWeaponId(p.weapon) ? WEAPONS[p.weapon].model : '', p.weaponTier);
      // Thần khí / Hồn Binh: their look behind the back (Bát Môn gates lit, Hồn Binh ready).
      actor.model.setBackGear?.(state.castle ? p.weapon : '', p.weaponTier);
      actor.model.setTierAura?.(state.castle && !p.downed && isWeaponId(p.weapon) && p.weapon !== 'FIST' ? p.weaponTier : 0);
      actor.model.setBackState?.(openGates.get(p.id) ?? 0, (state.gameTime ?? 0) >= (this.honAt.get(p.id) ?? 0));
      // Pháp Tướng: slower, heavier swings (the server's attacks are slower by AVATAR.slow too).
      const heavy = !!state.castle && isWeaponId(p.weapon) && p.weapon !== 'FIST' && hasAvatar(p.weaponTier, parseKit(p.kit).armor, parseKit(p.kit).lost);
      actor.model.setAttackSpeed?.(heavy ? 1 / AVATAR.slow : 1);
      this.avatars.get(p.id)?.body.setAttackSpeed?.(heavy ? 1 / AVATAR.slow : 1);
      // Thức Tỉnh: the class mark around the hands (brighter while R runs, pulsing when it is ready).
      if (state.castle && isClassId(p.heroClass)) {
        const now = state.gameTime ?? 0;
        const full = state.players.get(p.id);
        actor.model.setClassMark?.(p.heroClass, {
          active: now < p.skillUntil,
          ready: now >= (full?.skillReady ?? 0),
          hp: Math.max(0, Math.min(1, (full?.hp ?? 100) / maxHpFor(parseKit(p.kit).armor))),
          elementColor: isElementId(p.element) ? Number.parseInt(CASTLE_ELEMENTS[p.element].color.slice(1), 16) : 0x7be0ff,
        });
      } else actor.model.setClassMark?.('', { active: false, ready: false, hp: 1, elementColor: 0 });
      // Vua Vũ Khí: copies of the weapon in hand float beside you.
      const king = state.castle ? parsePerks(p.perks).KING ?? 0 : 0;
      actor.model.setCopies?.(Math.min(2, king), isWeaponId(p.weapon) ? WEAPONS[p.weapon].model : '', p.weaponTier);
      if (state.currentGame === 'CASTLE') {
        const kit = parseKit(p.kit ?? '');
        actor.model.setGear?.(kit.armor, kit.guard);
      }
      if (p.id === this.net.localId) this.syncLocal(p, actor, now);
      else actor.interp.push(now, p.x, p.y, p.z, p.yaw, Math.hypot(p.vx, p.vz), p.grounded);
    });
    for (const [id, a] of this.actors) {
      if (a.generation === gen) continue;
      a.tag?.dispose();
      a.model.dispose();
      this.actors.delete(id);
    }
  }

  /** Which character to show: zombies in "Zombie Lây Lan" turn into the zombie, otherwise the player's pick. */
  private shownCharacter(p: NetPlayer): string {
    const state = this.net.getState();
    if (state?.currentGame === 'ZOMBIE' && p.team === TEAM_ZOMBIE && this.net.getPhase() !== 'LOBBY') return 'character-zombie';
    return characterFor(p.character, p.slot);
  }

  private ensureActor(p: NetPlayer, gen: number): Actor {
    let a = this.actors.get(p.id);
    const character = this.shownCharacter(p);
    if (a && a.character !== character) {
      // Swap the body (e.g. infected): keep position, tag and interpolation history.
      const old = a.model;
      const model = createCharacterBody(this.ctx.materials, p.slot, character);
      model.group.position.copy(old.group.position);
      model.group.rotation.y = old.group.rotation.y;
      model.group.visible = old.group.visible;
      this.root.add(model.group);
      if (a.tag) a.tag.attach(model.group, model.tagHeight);
      old.dispose();
      a.model = model;
      a.character = character;
      if (p.id === this.net.localId && this.local) {
        this.local = null; // rebuilt around the new body on this snapshot
        this.predictor.clear();
      }
      if (character === 'character-zombie') audio.play('out', 0.12);
    }
    if (!a) {
      const look = SLOT_LOOKS[p.slot] ?? SLOT_LOOKS[0]!;
      const model = createCharacterBody(this.ctx.materials, p.slot, character);
      model.group.position.set(p.x, p.y, p.z);
      this.root.add(model.group);
      let tag: NameTag | null = null;
      if (p.id !== this.net.localId) {
        tag = new NameTag(p.nickname, look.color);
        tag.attach(model.group, model.tagHeight);
      }
      a = { model, interp: new RemoteInterpolator(), generation: gen, tag, character, airJumps: 0 };
      this.actors.set(p.id, a);
    }
    a.generation = gen;
    return a;
  }

  /** Local player: predicted while it can move in a movement game, otherwise shown like everyone else. */
  private syncLocal(p: NetPlayer, actor: Actor, now: number): void {
    const step = this.view?.step ?? null;
    const canMove = step !== null && this.net.getPhase() === 'ROUND_PLAYING' && p.alive && p.roundState === 'ACTIVE';
    if (!canMove || !step) {
      if (this.local) {
        this.local = null;
        this.predictor.clear();
        this.batch.i.length = 0;
      }
      actor.interp.push(now, p.x, p.y, p.z, p.yaw, Math.hypot(p.vx, p.vz), p.grounded);
      return;
    }
    if (!this.seqInitialized) {
      this.predictor.setNextSeq(p.lastSeq + 1);
      this.seqInitialized = true;
    }
    // Bát Môn: the gates open (from the GATE flashes) set the jump height — the server's step reads the same plain property.
    (p as { gate?: number }).gate = openGates.get(this.net.localId) ?? 0;
    if (!this.local || !this.localStep) {
      // NetPlayer is the live schema object, so stun/haste changes reach the wrapped step automatically.
      this.localStep = effectStep(step, this.effects.field, p, this.net.localId);
      this.local = new PlayerController(this.localStep, actor.model, p.x, p.z, p.yaw);
      this.predictor.clear();
      this.accumulator = 0;
    }
    const s = this.local.state;
    const bx = s.x;
    const by = s.y;
    const bz = s.z;
    this.predictor.reconcile(s, p, p.lastSeq, this.localStep);
    this.local.applyCorrection(s.x - bx, s.y - by, s.z - bz);
    // Keep the interpolator primed so switching back to interpolation does not jump.
    actor.interp.push(now, p.x, p.y, p.z, p.yaw, Math.hypot(p.vx, p.vz), p.grounded);
  }

  private async loadView(game: MinigameId): Promise<void> {
    this.viewGame = game;
    const token = ++this.viewToken;
    const factory = await VIEW_LOADERS[game]();
    if (token !== this.viewToken) return; // superseded or disposed while loading
    this.disposeView();
    const viewRoot = new THREE.Group();
    const resources = new ResourceTracker();
    this.root.add(viewRoot);
    this.view = factory(viewRoot, this.root, this.ctx, resources);
    this.viewRoot = viewRoot;
    this.viewResources = resources;
    this.pendingPreset = this.view.cameraPreset;
    this.local = null; // new game, new step function
    this.predictor.clear();
  }

  private disposeView(): void {
    this.view?.dispose();
    this.view = null;
    this.frame = null;
    this.viewResources?.dispose();
    this.viewResources = null;
    this.viewRoot?.removeFromParent();
    this.viewRoot?.clear();
    this.viewRoot = null;
  }
}

export function createMatchScene(ctx: SceneContext, net: MatchNetAdapter): GameScene {
  return new MatchScene(ctx, net);
}
