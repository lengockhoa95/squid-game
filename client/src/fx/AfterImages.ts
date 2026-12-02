import * as THREE from 'three';
import type { CharacterBody } from '../player/CharacterBody.ts';

/** How many afterimages follow a runner, how far apart in time, and how strong each one is. */
const COUNT = 4;
const GAP = 0.07;
const OPACITY = [0.5, 0.38, 0.26, 0.15];
/** How fast the whole trail fades in / out (per second). */
const FADE = 7;

interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface Trail {
  bodies: CharacterBody[];
  mats: THREE.MeshBasicMaterial[];
  hist: Sample[];
  fade: number;
}

/**
 * Tàn ảnh: a super-fast runner (Bát Môn from the sixth gate) leaves four glowing copies of itself
 * behind, each where the runner was a moment ago, running in the same pose.
 */
export class AfterImages {
  private readonly trails = new Map<string, Trail>();
  private clock = 0;

  private readonly root: THREE.Object3D;

  constructor(root: THREE.Object3D) {
    this.root = root;
  }

  /** Once per frame, before the `update` calls. */
  step(dt: number): void {
    this.clock += dt;
  }

  /** One frame for one character. `on`: it is running fast right now. `make` builds a body (only when needed). */
  update(id: string, pos: THREE.Vector3, yaw: number, speed: number, on: boolean, color: number, dt: number, make: () => CharacterBody): void {
    let tr = this.trails.get(id);
    if (!tr) {
      if (!on) return;
      tr = this.build(make);
      this.trails.set(id, tr);
    }
    tr.hist.push({ t: this.clock, x: pos.x, y: pos.y, z: pos.z, yaw });
    const oldest = this.clock - COUNT * GAP - 0.3;
    while (tr.hist.length > 2 && tr.hist[0]!.t < oldest) tr.hist.shift();
    tr.fade = Math.max(0, Math.min(1, tr.fade + (on ? dt : -dt) * FADE));
    for (let i = 0; i < COUNT; i++) {
      const body = tr.bodies[i]!;
      body.group.visible = tr.fade > 0.02;
      if (!body.group.visible) continue;
      const s = this.sampleAt(tr.hist, this.clock - (i + 1) * GAP);
      body.group.position.set(s.x, s.y, s.z);
      body.group.rotation.y = s.yaw;
      body.animate(dt, Math.min(speed, 6), true);
      const m = tr.mats[i]!;
      m.color.setHex(color);
      m.opacity = OPACITY[i]! * tr.fade;
    }
  }

  /** Where the runner was at time `t` (the oldest known place if that is further back). */
  private sampleAt(hist: Sample[], t: number): Sample {
    let hi = hist.length - 1;
    while (hi > 0 && hist[hi - 1]!.t >= t) hi--;
    const b = hist[hi]!;
    const a = hist[Math.max(0, hi - 1)]!;
    if (a === b || b.t <= a.t) return b.t <= t || a === b ? { ...b } : { ...a };
    const f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    let dyaw = b.yaw - a.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    return { t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, yaw: a.yaw + dyaw * f };
  }

  private build(make: () => CharacterBody): Trail {
    const bodies: CharacterBody[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < COUNT; i++) {
      const body = make();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      body.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = mat;
          m.castShadow = false;
        }
        if ((o as THREE.Sprite).isSprite) o.visible = false;
      });
      body.setNinja?.(true);
      body.group.visible = false;
      this.root.add(body.group);
      bodies.push(body);
      mats.push(mat);
    }
    return { bodies, mats, hist: [], fade: 0 };
  }

  /** Drop the trails of characters that are gone. */
  forget(keep: (id: string) => boolean): void {
    for (const id of [...this.trails.keys()]) {
      if (keep(id)) continue;
      this.release(id);
    }
  }

  private release(id: string): void {
    const tr = this.trails.get(id);
    if (!tr) return;
    for (const b of tr.bodies) {
      this.root.remove(b.group);
      b.dispose();
    }
    for (const m of tr.mats) m.dispose();
    this.trails.delete(id);
  }

  dispose(): void {
    for (const id of [...this.trails.keys()]) this.release(id);
  }
}
