import { MOVEMENT } from '../config/movement.ts';
import { cardMods, parseCards, type CardMods } from '../cards/cards.ts';
import { pushOutOfBodies } from '../sim/bodies.ts';
import type { CharacterState, MoveIntent } from '../sim/kinematics.ts';
import type { StepFn } from '../sim/step.ts';
import { ELEMENT_FX } from './elements.ts';
import { TD_PRESSURE, hasAcc, jumpStyle, kitPinned, mountFlies, superJump } from '../minigames/castle.ts';

/** Area effects that change movement. Server owns the real list; clients mirror it from the synced state. */
export interface ElementField {
  /** `y` = height of the floor the effect was placed on (multi-level maps). */
  pillars: Array<{ x: number; y: number; z: number; until: number }>;
  puddles: Array<{ x: number; y: number; z: number; until: number; owner: string }>;
  /** Client prediction only: other characters as static obstacles (the server collides pairs itself). */
  bodies: Array<{ x: number; y: number; z: number }>;
}

/** Timed statuses on one character (game-time seconds). PlayerState satisfies this. */
export interface ElementStatus {
  stunUntil: number;
  hasteUntil: number;
  /** Card levels, synced as "BUNNY:2,SPEED:1" (movement cards apply in the step). */
  cards: string;
  /** Game-specific speed multiplier (e.g. zombies), 1 = normal. */
  moveMul?: number;
  /** Móc câu (Thủ Thành): flying to (hookX, hookY, hookZ) until hookUntil. */
  hookUntil?: number;
  hookX?: number;
  hookY?: number;
  hookZ?: number;
  /** Riding a flying mount: hold this height (shared by server and prediction). */
  mount?: string;
  /** Thủ Thành: weapon in hand — shapes the double jump (see jumpStyle). */
  weapon?: string;
  weaponTier?: number;
  /** Thủ Thành, Bát Môn: gates open (jumps get huge from gate 6). */
  gate?: number;
  /** Thủ Thành kit ("kills:armor:guard:acc"): Cánh Hỏa Long glides. */
  kit?: string;
}

/** Flying mounts' starting height (the dragon); Space / C move it by FLY_STEP within the limits. */
export const FLY_HEIGHT = 11;
export const FLY_STEP = 3;
export const FLY_MIN = 1.5;
export const FLY_MAX = 16;

/** Grappling hook pull speed (m/s). */
export const HOOK_SPEED = 24;

/** Everyone can jump once more in mid-air. */
export const AIR_JUMPS = 1;
/** Cánh Hỏa Long: fall no faster than this (m/s); travel this much farther after the double jump. */
const WINGS_FALL = 4.5;
const WINGS_AIR = 1.25;
/** The air jump is a bit weaker than a ground jump. */
const AIR_JUMP_POWER = 0.85;

export function createElementField(): ElementField {
  return { pillars: [], puddles: [], bodies: [] };
}

/**
 * Wrap a minigame step with element effects. Pure and allocation-free per call, so the server
 * simulation and the client prediction produce the same result for the same field/status.
 */
export function effectStep(base: StepFn, field: ElementField, status: ElementStatus, selfId: string): StepFn {
  const tmp: MoveIntent = { dirX: 0, dirZ: 0, jump: false };
  let cardsKey = '';
  let mods: CardMods = cardMods({});
  return (s, intent, dt, t) => {
    if (status.hookUntil !== undefined && t < status.hookUntil) {
      // Reeled in by the hook: fly straight to the anchor, then stand on it.
      const dx = (status.hookX ?? s.x) - s.x;
      const dy = (status.hookY ?? s.y) - s.y;
      const dz = (status.hookZ ?? s.z) - s.z;
      const d = Math.hypot(dx, dy, dz);
      const step = HOOK_SPEED * dt;
      s.vx = s.vy = s.vz = 0;
      if (d <= step) {
        s.x += dx;
        s.y += dy;
        s.z += dz;
        s.grounded = true;
        s.airJumps = 0;
      } else {
        s.x += (dx / d) * step;
        s.y += (dy / d) * step;
        s.z += (dz / d) * step;
        s.grounded = false;
      }
      return;
    }
    if (status.cards !== cardsKey) {
      cardsKey = status.cards;
      mods = cardMods(parseCards(cardsKey));
    }
    let mul = 1;
    let jump = intent.jump;
    if (t < status.stunUntil) {
      mul = 0;
      jump = false;
    } else if (!mods.slowImmune && inPuddle(s, field, selfId, t)) {
      mul = ELEMENT_FX.puddleSlow;
    }
    tmp.dirX = intent.dirX * mul;
    tmp.dirZ = intent.dirZ * mul;
    tmp.jump = jump;
    // Phi Thăng Linh Dực: on foot, with the double jumps used up, one more jump takes off.
    // Thiên Đế áp chế: no flying at all while it lives.
    const pinned = kitPinned(status.kit);
    const mountFly = !pinned && mountFlies(status.mount);
    const wingsOn = !pinned && !status.mount && status.kit !== undefined && hasAcc(status.kit, 'SOAR');
    if (wingsOn && s.flyY === undefined && jump && !s.grounded && (s.airJumps ?? 0) >= AIR_JUMPS + mods.extraAirJumps) {
      s.flyY = Math.max(FLY_MIN, Math.min(FLY_MAX, s.y + FLY_STEP));
      jump = false;
    }
    const soaring = wingsOn && s.flyY !== undefined;
    if (mountFly || soaring) {
      // Flying: jump / down change the flight level instead of jumping.
      const level = s.flyY ?? FLY_HEIGHT;
      if (jump) s.flyY = Math.min(FLY_MAX, level + FLY_STEP);
      else if (intent.down && mul > 0) {
        // On wings, going down from the lowest level lands you.
        if (soaring && level <= FLY_MIN + 0.01) s.flyY = undefined;
        else s.flyY = Math.max(FLY_MIN, level - FLY_STEP);
      }
      tmp.jump = false;
    } else if (s.flyY !== undefined) {
      s.flyY = undefined; // got off the dragon
    }
    const flying = mountFly || (wingsOn && s.flyY !== undefined);
    const steps = t < status.hasteUntil && mul > 0 ? 2 : 1;
    for (let k = 0; k < steps; k++) {
      const wasGrounded = s.grounded;
      base(s, tmp, dt, t);
      if (tmp.jump) {
        if (wasGrounded && !s.grounded && s.vy > 0) {
          s.vy *= mods.jumpMul * (status.mount ? 1 : superJump(status.weapon, status.gate)); // higher normal jump (a super ninja leaps far higher)
        } else if (!wasGrounded && (s.airJumps ?? 0) < AIR_JUMPS + mods.extraAirJumps) {
          s.vy = MOVEMENT.jumpVelocity * mods.jumpMul * AIR_JUMP_POWER * jumpStyle(status.weapon, status.weaponTier).vy * (status.mount ? 1 : superJump(status.weapon, status.gate)); // double jump (with a flip on screen)
          s.airJumps = (s.airJumps ?? 0) + 1;
        }
      }
      // After the double jump: some weapons carry you farther until you land.
      // Cánh Hỏa Long: farther after the double jump, and a slow glide down.
      const wings = !status.mount && status.kit !== undefined && hasAcc(status.kit, 'WINGS');
      const air = !s.grounded && (s.airJumps ?? 0) > 0 && !status.mount ? jumpStyle(status.weapon, status.weaponTier).air * (wings ? WINGS_AIR : 1) : 1;
      if (wings && !s.grounded && s.vy < -WINGS_FALL) s.vy = -WINGS_FALL;
      const speedMul = mods.speedMul * (status.moveMul || 1) * air * (pinned ? TD_PRESSURE.move : 1);
      if (speedMul !== 1 && mul > 0) {
        s.x += s.vx * dt * (speedMul - 1);
        s.z += s.vz * dt * (speedMul - 1);
      }
      if (flying) {
        // On the dragon (or wings): Space climbs, C dives (a level each press); glide there, never fall.
        const target = Math.max(FLY_MIN, Math.min(FLY_MAX, s.flyY ?? FLY_HEIGHT));
        s.flyY = target;
        s.y += (target - s.y) * Math.min(1, dt * 2.5);
        s.vy = 0;
        s.grounded = false;
        s.airJumps = 0;
      }
      resolvePillars(s, field, t);
      if (field.bodies.length > 0) pushOutOfBodies(s, field.bodies);
      if (s.grounded) s.airJumps = 0;
      tmp.jump = false;
    }
  };
}

function inPuddle(s: CharacterState, field: ElementField, selfId: string, t: number): boolean {
  const r2 = ELEMENT_FX.puddleRadius * ELEMENT_FX.puddleRadius;
  for (const p of field.puddles) {
    if (t >= p.until || p.owner === selfId || Math.abs(s.y - p.y) > 0.5) continue;
    const dx = s.x - p.x;
    const dz = s.z - p.z;
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

/** Push the character out of every active pillar (vertical cylinders standing on y=0). */
export function resolvePillars(s: CharacterState, field: ElementField, t: number): void {
  const minD = ELEMENT_FX.pillarRadius + MOVEMENT.radius;
  for (const p of field.pillars) {
    if (t >= p.until || s.y >= p.y + ELEMENT_FX.pillarHeight || s.y < p.y - 1) continue;
    let dx = s.x - p.x;
    let dz = s.z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minD * minD) continue;
    const d = Math.sqrt(d2);
    if (d < 1e-6) {
      dx = 0;
      dz = 1;
    } else {
      dx /= d;
      dz /= d;
    }
    const push = minD - d;
    s.x += dx * push;
    s.z += dz * push;
    const vn = s.vx * dx + s.vz * dz;
    if (vn < 0) {
      s.vx -= vn * dx;
      s.vz -= vn * dz;
    }
  }
}
