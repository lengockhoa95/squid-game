import * as THREE from 'three';
import { fxTexture, type Particles } from './Particles.ts';
import { shake } from '../core/CameraManager.ts';

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * The level-5 looks of the elements that had no big moment of their own:
 * Cuồng Lôi storm bolts, U Minh shadow hands / ink bloom, Càn Khôn's seal and space rift,
 * Huyễn Ảnh clones shattering like glass, Hư Không Thuấn Sát cuts. One-shot, built on Particles.
 */
export class UltFx {
  private readonly shardGeo = new THREE.TetrahedronGeometry(0.16, 0);
  private readonly shardMat = new THREE.MeshBasicMaterial({ color: 0x9dffd0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly fingerGeo = new THREE.ConeGeometry(0.09, 1, 5).translate(0, 0.5, 0);
  private readonly palmGeo = new THREE.SphereGeometry(0.28, 10, 8);
  private readonly handMat = new THREE.MeshBasicMaterial({ color: 0x0c0618, transparent: true, opacity: 0.92, depthWrite: false });
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1);
  private yinYang: THREE.Texture | null = null;

  private readonly fx: Particles;
  private readonly near: (x: number, z: number, r: number) => boolean;

  constructor(fx: Particles, near: (x: number, z: number, r: number) => boolean) {
    this.fx = fx;
    this.near = near;
  }

  dispose(): void {
    this.shardGeo.dispose();
    this.shardMat.dispose();
    this.fingerGeo.dispose();
    this.palmGeo.dispose();
    this.handMat.dispose();
    this.planeGeo.dispose();
    this.yinYang?.dispose();
  }

  // --- Cuồng Lôi ------------------------------------------------------------------------------

  /** A storm bolt: thick white core from the low cloud, scorch, sparks crawling over the ground. */
  stormBolt(x: number, y: number, z: number, local: boolean): void {
    const fx = this.fx;
    fx.bolt({ x, y, z }, 0x9fd8ff, 5);
    // A second, fatter core so it reads as a strike from the storm.
    fx.beam(v3(x, y + 5, z), v3(x, y, z), 0xffffff, 0.7, 0.18);
    fx.beam(v3(x, y + 5, z), v3(x, y, z), 0x7ab8ff, 2.2, 0.28);
    fx.sprite({ tex: 'light_01', color: 0xdff0ff, pos: { x, y: y + 0.4, z }, life: 0.3, size: 6, size1: 2 });
    fx.decal('circle_01', 0x9fd8ff, { x, y: y + 0.08, z }, 0, 0, 0.4, 3.4, 0.35);
    // Electricity crawling outward over the ground.
    for (let k = 0; k < 5; k++) {
      const a = Math.random() * TAU;
      let cur = v3(x, y + 0.1, z);
      for (let s = 0; s < 3; s++) {
        const next = cur.clone().add(v3(Math.cos(a + rnd(-0.6, 0.6)) * rnd(0.5, 0.9), 0, Math.sin(a + rnd(-0.6, 0.6)) * rnd(0.5, 0.9)));
        fx.beam(cur, next, s === 0 ? 0xffffff : 0x9fd8ff, 0.35, 0.3 + s * 0.05);
        cur = next;
      }
    }
    fx.sparks({ x, y: y + 0.3, z }, 0xfff27a, 10, 6);
    if (local) shake(0.08);
  }

  // --- U Minh ---------------------------------------------------------------------------------

  /** Hắc Dạ opening: night pours out of the centre like ink. */
  nightBloom(x: number, y: number, z: number, r: number): void {
    const fx = this.fx;
    fx.decal('circle_01', 0x3a1a6a, { x, y: y + 0.08, z }, 0, 0, 1, r * 2.4, 0.8, false, 0.8);
    fx.sprite({ tex: 'magic_01', color: 0x7a4aff, pos: { x, y: y + 1, z }, life: 0.9, size: 1, size1: r * 1.6, spin: 1.5, opacity: 0.8 });
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * TAU;
      const sp = r * rnd(1.2, 1.7);
      fx.sprite({ tex: 'smoke_01', color: 0x0e0820, pos: { x, y: y + 0.4, z }, vel: { x: Math.cos(a) * sp, y: 0.3, z: Math.sin(a) * sp }, life: 0.8, size: 2, size1: 4.5, additive: false, opacity: 0.85, spin: 1 });
    }
    if (this.near(x, z, r + 4)) shake(0.15);
  }

  /** Hắc Dạ closing: the dark pulls back into the centre and is gone. */
  nightCollapse(x: number, y: number, z: number, r: number): void {
    const fx = this.fx;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      fx.sprite({ tex: 'smoke_01', color: 0x140a28, pos: { x: x + Math.cos(a) * r, y: y + 0.5, z: z + Math.sin(a) * r }, vel: { x: -Math.cos(a) * r * 2, y: 0.2, z: -Math.sin(a) * r * 2 }, life: 0.5, size: 3, size1: 0.8, additive: false, opacity: 0.8, spin: 2 });
    }
    fx.sprite({ tex: 'magic_01', color: 0x9a6aff, pos: { x, y: y + 1, z }, life: 0.5, size: r * 1.2, size1: 0.2, spin: -6 });
  }

  /** A shadow hand rising out of the ground, closing on (x, z) and sinking back. */
  shadowHand(x: number, y: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.1, z);
    g.rotation.y = Math.random() * TAU;
    const palm = new THREE.Mesh(this.palmGeo, this.handMat);
    palm.scale.set(1, 1.3, 0.7);
    palm.position.y = 0.3;
    g.add(palm);
    const fingers: THREE.Object3D[] = [];
    for (let k = 0; k < 5; k++) {
      const pivot = new THREE.Object3D();
      const a = (k / 5 - 0.4) * 2.2;
      pivot.position.set(Math.sin(a) * 0.22, 0.55, Math.cos(a) * 0.08);
      pivot.rotation.y = a;
      const f = new THREE.Mesh(this.fingerGeo, this.handMat);
      f.scale.set(1, k === 0 ? 0.6 : 0.85, 1);
      pivot.add(f);
      g.add(pivot);
      fingers.push(pivot);
    }
    this.fx.sprite({ tex: 'smoke_01', color: 0x1a0a30, pos: { x, y: y + 0.3, z }, life: 0.8, size: 1, size1: 2.2, additive: false, opacity: 0.7 });
    this.fx.custom(g, 1.1, (f) => {
      // Up (0–0.3), grab (0.3–0.55), hold, sink (0.8–1).
      const up = Math.min(1, f / 0.3) * (f > 0.8 ? Math.max(0, (1 - f) / 0.2) : 1);
      g.scale.set(1, Math.max(0.01, up) * 1.6, 1);
      const close = Math.max(0, Math.min(1, (f - 0.3) / 0.25));
      for (const p of fingers) p.rotation.x = 0.5 - close * 1.4;
    });
  }

  // --- Càn Khôn -------------------------------------------------------------------------------

  /**
   * Đại Càn Khôn: a huge turning yin-yang seal of violet and gold, waves of warped space, and a
   * crack of space tearing open in the air over the centre.
   */
  seal(x: number, y: number, z: number, r: number): void {
    const fx = this.fx;
    const g = new THREE.Group();
    g.position.set(x, y + 0.07, z);
    const mk = (map: THREE.Texture, color: number, size: number, opacity: number) => {
      const m = new THREE.Mesh(this.planeGeo, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.scale.setScalar(size);
      g.add(m);
      return m;
    };
    const outer = mk(fxTexture('magic_01'), 0xd27dff, r * 2.3, 0.7);
    const yy = mk(this.yinYangTexture(), 0xffffff, r * 1.1, 0.85);
    yy.position.y = 0.02;
    const ring = mk(fxTexture('circle_01'), 0xffd36a, r * 2.6, 0.45);
    const mats = [outer, yy, ring].map((m) => m.material as THREE.MeshBasicMaterial);
    fx.custom(g, 2.2, (f, dt) => {
      const open = Math.min(1, f / 0.12);
      const fade = f > 0.7 ? Math.max(0, (1 - f) / 0.3) : 1;
      outer.scale.setScalar(r * 2.3 * (0.4 + 0.6 * open));
      outer.rotation.z += dt * 0.9;
      yy.rotation.z -= dt * 2.2;
      ring.rotation.z += dt * 0.4;
      mats[0]!.opacity = 0.7 * fade;
      mats[1]!.opacity = 0.85 * fade * open;
      mats[2]!.opacity = 0.45 * fade;
    }, () => mats.forEach((m) => m.dispose()));
    // Waves of warped space rolling out.
    for (let k = 0; k < 3; k++) {
      fx.custom(new THREE.Object3D(), 0.2 + k * 0.25, (f) => {
        if (f < 0.98) return;
        fx.decal('circle_01', k % 2 ? 0xffd36a : 0xd27dff, { x, y: y + 0.1, z }, 0, 0, 1, r * 2.6, 0.6);
        fx.decal('twirl_01', 0xd27dff, { x, y: y + 0.12, z }, Math.random() * 6, 0, r * 0.5, r * 2, 0.6, true, 0.6);
        return false;
      });
    }
    this.rift(x, y, z, r);
    if (this.near(x, z, r + 6)) shake(0.3);
  }

  /** A crack of space hanging in the air: tears open, flickers, things get sucked in, snaps shut. */
  rift(x: number, y: number, z: number, r: number): void {
    const fx = this.fx;
    const H = 5;
    const yaw = Math.random() * TAU;
    // Jagged vertical line in its own plane.
    const n = 12;
    const pts: Array<[number, number]> = [];
    for (let k = 0; k <= n; k++) pts.push([k === 0 || k === n ? 0 : (Math.random() - 0.5) * 0.9, (k / n) * H]);
    const strip = (wide: number) => {
      const pos: number[] = [];
      const idx: number[] = [];
      pts.forEach(([px, py], k) => {
        const w = (0.04 + 0.4 * Math.sin((k / n) * Math.PI)) * wide;
        pos.push(px - w, py, 0, px + w, py, 0);
        if (k < n) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      return geo;
    };
    const g = new THREE.Group();
    g.position.set(x, y + 0.6, z);
    g.rotation.y = yaw;
    const parts = [
      { geo: strip(3.2), mat: new THREE.MeshBasicMaterial({ color: 0x7a2aff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }) },
      { geo: strip(1.4), mat: new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }) },
      { geo: strip(0.6), mat: new THREE.MeshBasicMaterial({ color: 0x05010c, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }) },
    ];
    for (const p of parts) {
      const m = new THREE.Mesh(p.geo, p.mat);
      m.frustumCulled = false;
      g.add(m);
    }
    // Facing the camera side doesn't matter much: a second copy crosswise reads from any angle.
    const cross = g.clone();
    cross.rotation.y = yaw + Math.PI / 2;
    cross.position.set(0, 0, 0);
    cross.rotation.set(0, Math.PI / 2, 0);
    g.add(cross);
    fx.custom(g, 1.8, (f) => {
      const open = f < 0.15 ? f / 0.15 : f > 0.85 ? Math.max(0.01, (1 - f) / 0.15) : 1 + Math.sin(f * 60) * 0.06;
      g.scale.set(open, 1, open);
      parts[0]!.mat.opacity = 0.5 * Math.min(1, open);
      parts[1]!.mat.opacity = (0.7 + Math.random() * 0.3) * Math.min(1, open);
      // Shards and dust sucked into the crack.
      if (Math.random() < 0.6) {
        const a = Math.random() * TAU;
        const d = rnd(2, r * 0.6);
        const h = rnd(0.8, H);
        fx.sprite({ tex: Math.random() < 0.5 ? 'spark_01' : 'star_01', color: Math.random() < 0.5 ? 0xd27dff : 0xffd36a, pos: { x: x + Math.cos(a) * d, y: y + h, z: z + Math.sin(a) * d }, vel: { x: -Math.cos(a) * d * 2.5, y: 0, z: -Math.sin(a) * d * 2.5 }, life: 0.4, size: 0.4, size1: 0.05, spin: 4 });
      }
    }, () => parts.forEach((p) => {
      p.geo.dispose();
      p.mat.dispose();
    }));
    // Cracks of light running over the ground from the centre.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + rnd(-0.3, 0.3);
      let cur = v3(x, y + 0.08, z);
      for (let s = 0; s < 4; s++) {
        const step = r * 0.2;
        const next = cur.clone().add(v3(Math.cos(a + rnd(-0.5, 0.5)) * step, 0, Math.sin(a + rnd(-0.5, 0.5)) * step));
        fx.beam(cur, next, s % 2 ? 0xffd36a : 0xd27dff, 0.4, 1.4);
        cur = next;
      }
    }
    fx.sprite({ tex: 'light_01', color: 0xe0b0ff, pos: { x, y: y + H * 0.6, z }, life: 0.4, size: 8, size1: 2 });
  }

  /** One monster flung home by Đại Càn Khôn: a pillar of light takes it, another sets it down. */
  homePillar(x: number, y: number, z: number, x2: number, z2: number): void {
    const fx = this.fx;
    for (const [px, pz, c] of [[x, z, 0xd27dff], [x2, z2, 0xffd36a]] as const) {
      fx.beam(v3(px, y, pz), v3(px, y + 7, pz), 0xffffff, 0.5, 0.5);
      fx.beam(v3(px, y, pz), v3(px, y + 7, pz), c, 1.8, 0.7);
      fx.sprite({ tex: 'light_01', color: c, pos: { x: px, y: y + 1, z: pz }, life: 0.5, size: 3.5, size1: 1 });
      for (let k = 0; k < 5; k++) fx.sprite({ tex: 'star_01', color: c, pos: { x: px + rnd(-0.4, 0.4), y: y + 0.4, z: pz + rnd(-0.4, 0.4) }, vel: { x: 0, y: rnd(4, 8), z: 0 }, life: 0.6, size: 0.4, size1: 0.05, spin: 3 });
    }
  }

  private yinYangTexture(): THREE.Texture {
    if (this.yinYang) return this.yinYang;
    const S = 128;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const R = S / 2 - 4;
    const cx = S / 2;
    const violet = '#b05cff';
    const gold = '#ffd36a';
    g.translate(cx, cx);
    // Two halves.
    g.fillStyle = gold;
    g.beginPath();
    g.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
    g.fill();
    g.fillStyle = violet;
    g.beginPath();
    g.arc(0, 0, R, Math.PI / 2, Math.PI * 1.5);
    g.fill();
    // The S curve and the dots.
    g.fillStyle = gold;
    g.beginPath();
    g.arc(0, -R / 2, R / 2, 0, TAU);
    g.fill();
    g.fillStyle = violet;
    g.beginPath();
    g.arc(0, R / 2, R / 2, 0, TAU);
    g.fill();
    g.fillStyle = violet;
    g.beginPath();
    g.arc(0, -R / 2, R / 7, 0, TAU);
    g.fill();
    g.fillStyle = gold;
    g.beginPath();
    g.arc(0, R / 2, R / 7, 0, TAU);
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.stroke();
    this.yinYang = new THREE.CanvasTexture(c);
    return this.yinYang;
  }

  // --- Huyễn Ảnh ------------------------------------------------------------------------------

  /** A clone breaking like a mirror: a flash, jade shards flying, a green shock ring. */
  shatter(x: number, y: number, z: number): void {
    const fx = this.fx;
    const c = { x, y: y + 1, z };
    fx.sprite({ tex: 'light_01', color: 0xbfffe0, pos: c, life: 0.25, size: 4, size1: 1 });
    fx.sprite({ tex: 'star_01', color: 0xffffff, pos: c, life: 0.2, size: 0.5, size1: 3, spin: 6 });
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU + rnd(-0.2, 0.2);
      const d = rnd(1.5, 3.5);
      const shard = new THREE.Mesh(this.shardGeo, this.shardMat);
      shard.scale.set(rnd(0.6, 1.4), rnd(1, 2.2), rnd(0.2, 0.5));
      shard.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      fx.lob(shard, v3(x, y + rnd(0.5, 1.6), z), v3(x + Math.cos(a) * d, y + 0.05, z + Math.sin(a) * d), rnd(0.35, 0.55), rnd(0.6, 1.4), () => {
        fx.sprite({ tex: 'star_01', color: 0x9dffd0, pos: { x: x + Math.cos(a) * d, y: y + 0.2, z: z + Math.sin(a) * d }, life: 0.3, size: 0.5, size1: 0.05 });
      });
    }
    fx.decal('circle_01', 0x7bffb0, { x, y: y + 0.1, z }, 0, 0, 0.6, 7, 0.45);
    fx.decal('circle_01', 0xdfffef, { x, y: y + 0.12, z }, 0, 0, 0.3, 4.5, 0.3);
    fx.sparks(c, 0x7bffb0, 10, 5);
    if (this.near(x, z, 8)) shake(0.15);
  }

  // --- Hư Không -------------------------------------------------------------------------------

  /**
   * One Thuấn Sát cut from (x2, z2) to (x, z): a white-violet slash line; `order` > 0 hangs a
   * glowing X on the target that bursts with all the others a beat later (cut first, burst after).
   */
  voidCut(x: number, y: number, z: number, x2: number, z2: number, order: number, local: boolean): void {
    const fx = this.fx;
    const a = v3(x2, y + 1, z2);
    const b = v3(x, y + 1, z);
    fx.beam(a, b, 0xffffff, 0.35, 0.45);
    fx.beam(a, b, 0x9b7bff, 1.3, 0.6);
    for (let k = 0; k < 4; k++) {
      const p = a.clone().lerp(b, Math.random());
      fx.sprite({ tex: 'spark_01', color: 0xd0c0ff, pos: p, vel: { x: rnd(-1, 1), y: rnd(0.5, 1.5), z: rnd(-1, 1) }, life: 0.4, size: 0.3, size1: 0.05 });
    }
    if (order <= 0) return;
    // The X: two crossed blades of light hanging on the target.
    const g = new THREE.Group();
    g.position.set(x, y + 1.1, z);
    const mat = new THREE.MeshBasicMaterial({ map: fxTexture('trace_01'), color: 0xc8b0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    for (const rz of [0.8, -0.8]) {
      const m = new THREE.Mesh(this.planeGeo, mat);
      m.rotation.z = rz;
      m.scale.set(0.25, 2, 1);
      g.add(m);
    }
    const HOLD = 0.75;
    let burst = false;
    fx.custom(g, HOLD + 0.15, (_f, _dt, age) => {
      // Always face the camera roughly: turn with the group's parent (world yaw from the cut).
      g.rotation.y = Math.atan2(x - x2, z - z2) + Math.PI / 2;
      const grow = Math.min(1, age / 0.08);
      mat.opacity = age < HOLD ? 0.95 * grow : Math.max(0, 1 - (age - HOLD) / 0.15);
      g.scale.setScalar(age < HOLD ? 0.6 + grow * 0.4 + Math.sin(age * 30) * 0.03 : 1 + (age - HOLD) * 6);
      if (!burst && age >= HOLD) {
        burst = true;
        const c = { x, y: y + 1.1, z };
        fx.sprite({ tex: 'light_01', color: 0xd0c0ff, pos: c, life: 0.3, size: 4.5, size1: 1 });
        fx.sprite({ tex: Math.random() < 0.5 ? 'slash_01' : 'slash_02', color: 0xffffff, pos: c, life: 0.25, size: 2.5, size1: 3.5 });
        fx.sprite({ tex: 'magic_01', color: 0x9b7bff, pos: c, life: 0.4, size: 0.5, size1: 3, spin: -6 });
        fx.sparks(c, 0xc0a8ff, 10, 6);
        fx.decal('circle_01', 0x9b7bff, { x, y: y + 0.1, z }, 0, 0, 0.4, 3.2, 0.35);
        if (local && order === 1) shake(0.22);
      }
    }, () => mat.dispose());
  }
}
