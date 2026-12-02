import * as THREE from 'three';
import { CASTLE_ELEMENTS, elementFromCode } from '@sp/shared';
import type { ElementEffect } from '@sp/shared/schema';
import { fxTexture, type Particles } from './Particles.ts';
import { shake } from '../core/CameraManager.ts';
import { audio } from '../audio/AudioManager.ts';

/** Thủ Thành element skills that live a while (drawn / moved every frame). */
const PERSISTENT = new Set(['E_FLAME', 'E_LAVA', 'E_VOLCANO', 'E_RUBBLE', 'E_DRAGON', 'E_BUBBLE', 'E_PRISON', 'E_STORM', 'E_TEMPEST', 'E_GHOST', 'E_RIFT']);
/** One-shot flashes (particles only). */
const ONE_SHOT = new Set(['E_LAVA_BOMB', 'E_GUST', 'E_GHOST_HIT', 'E_BURST', 'E_TOSS', 'E_IMMUNE', 'E_ULT']);

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const FIRE = () => (Math.random() < 0.5 ? 0xff7a2f : 0xffc23f);
const FIRE_TEX = () => (Math.random() < 0.5 ? 'flame_01' : 'fire_01') as 'flame_01' | 'fire_01';
/** Thủy Ngục: the water ball's radius (× the prison's) and how high its middle sits (× that radius). */
const PRISON_BALL = 0.75;
const PRISON_LIFT = 0.55;

/**
 * Visuals for the reworked Thủ Thành elements (spec 2026-12-02 §6): flamethrower, lava columns,
 * volcano, earth dragon, bubbles / water prison, thunder cloud, gusts, tempest, ghosts, rifts,
 * element bursts and the level-5 skill name over the caster's head.
 */
export class ElementSkillFx {
  private readonly fx: Particles;
  actorPos: (id: string) => THREE.Vector3 | null = () => null;
  localId = '';
  private readonly res: Array<{ dispose(): void }> = [];
  /** Objects owning per-effect materials / geometry (freed in release). */
  private readonly owned = new Set<THREE.Object3D>();
  private readonly discGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  private readonly ringGeo = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly rockGeo = new THREE.DodecahedronGeometry(1, 0);
  private readonly spikeGeo = new THREE.ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0);
  private readonly sphereGeo = new THREE.SphereGeometry(1, 24, 16);
  private readonly stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a7a68, flatShading: true });
  private readonly darkRockMat = new THREE.MeshLambertMaterial({ color: 0x2e2622, flatShading: true });
  private readonly moltenMat = new THREE.MeshLambertMaterial({ color: 0x5a2a1a, emissive: 0xff4a10, emissiveIntensity: 0.9, flatShading: true });
  private readonly bubbleMat = new THREE.MeshPhongMaterial({ color: 0x7fd0ff, emissive: 0x0a3050, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.3, depthWrite: false });
  private readonly waterWallMat = new THREE.MeshBasicMaterial({ color: 0x4ab0ff, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  private readonly waterFloorMat = new THREE.MeshBasicMaterial({ color: 0x2f8fff, transparent: true, opacity: 0.3, depthWrite: false });
  private readonly waterRingMat = new THREE.MeshBasicMaterial({ color: 0xcff0ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  private readonly shadowMat = new THREE.MeshBasicMaterial({ color: 0x0a0a14, transparent: true, opacity: 0.22, depthWrite: false });
  private readonly glowMat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: 0xff7a2f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly shineMat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly ghostBodyMat = new THREE.SpriteMaterial({ map: fxTexture('smoke_01'), color: 0x9a6aff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly ghostHeadMat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: 0xb08aff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly ghostEyeMat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: 0xf0e0ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

  constructor(fx: Particles) {
    this.fx = fx;
    this.res.push(
      this.discGeo, this.ringGeo, this.planeGeo, this.rockGeo, this.spikeGeo, this.sphereGeo,
      this.stoneMat, this.darkRockMat, this.moltenMat, this.bubbleMat, this.waterWallMat, this.waterFloorMat, this.waterRingMat, this.shadowMat,
      this.glowMat, this.shineMat, this.ghostBodyMat, this.ghostHeadMat, this.ghostEyeMat,
    );
  }

  handles(kind: string): boolean {
    return PERSISTENT.has(kind) || ONE_SHOT.has(kind);
  }

  dispose(): void {
    for (const o of [...this.owned]) this.freeOwned(o);
    for (const r of this.res) r.dispose();
  }

  /** A per-effect material (freed with the effect). */
  private own<M extends THREE.Material>(o: THREE.Object3D, m: M): M {
    this.owned.add(o);
    return m;
  }

  private freeOwned(o: THREE.Object3D): void {
    if (!this.owned.delete(o)) return;
    o.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh || !mesh.userData.own) return;
      (mesh.material as THREE.Material).dispose();
      if (mesh.userData.ownGeo) mesh.geometry.dispose();
      if (mesh.userData.ownMap) (mesh.material as THREE.MeshBasicMaterial).map?.dispose();
    });
  }

  private nearLocal(x: number, z: number, r: number): boolean {
    const me = this.actorPos(this.localId);
    return !!me && Math.hypot(me.x - x, me.z - z) < r;
  }

  // --- persistent ------------------------------------------------------------------------------

  create(e: ElementEffect): THREE.Object3D | null {
    if (!PERSISTENT.has(e.kind)) return ONE_SHOT.has(e.kind) ? new THREE.Group() : null;
    const g = new THREE.Group();
    const r = e.y2 || 2;
    const ownMesh = (geo: THREE.BufferGeometry, m: THREE.Material, ownGeo = false) => {
      const mesh = new THREE.Mesh(geo, this.own(g, m));
      mesh.userData.own = true;
      if (ownGeo) mesh.userData.ownGeo = true;
      return mesh;
    };
    switch (e.kind) {
      case 'E_LAVA': {
        // [0] warning ring, [1] glow (warning fill → lava pool), [2] crust.
        g.add(ownMesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })));
        g.add(ownMesh(this.planeGeo, new THREE.MeshBasicMaterial({ map: fxTexture('light_01'), color: 0xff2a1a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending })));
        const crust = ownMesh(this.planeGeo, new THREE.MeshBasicMaterial({ alphaMap: fxTexture('scorch_01'), color: 0x1a0a05, transparent: true, opacity: 0, depthWrite: false }));
        crust.rotation.y = Math.random() * TAU;
        crust.position.y = -0.02;
        g.add(crust);
        break;
      }
      case 'E_VOLCANO': {
        // [0] crater (rises), [1] glowing core, [2] danger ring.
        const crater = new THREE.Group();
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * TAU + Math.random() * 0.3;
          const rock = new THREE.Mesh(this.rockGeo, this.darkRockMat);
          rock.position.set(Math.cos(a) * 1.7, 0.3, Math.sin(a) * 1.7);
          rock.scale.set(rnd(0.55, 0.75), rnd(0.8, 1.2), rnd(0.55, 0.75));
          rock.rotation.set(Math.sin(a) * 0.4, Math.random() * TAU, -Math.cos(a) * 0.4);
          rock.castShadow = true;
          crater.add(rock);
        }
        for (let k = 0; k < 4; k++) {
          const a = Math.random() * TAU;
          const rock = new THREE.Mesh(this.rockGeo, this.moltenMat);
          rock.position.set(Math.cos(a) * 1.1, 0.1, Math.sin(a) * 1.1);
          rock.scale.setScalar(rnd(0.25, 0.4));
          crater.add(rock);
        }
        g.add(crater);
        const core = ownMesh(this.planeGeo, new THREE.MeshBasicMaterial({ map: fxTexture('light_01'), color: 0xff6a1a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        core.position.y = 0.25;
        g.add(core);
        g.add(ownMesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })));
        break;
      }
      case 'E_RUBBLE': {
        // [0] cracked ground, then a few loose stones.
        const crack = ownMesh(this.planeGeo, new THREE.MeshBasicMaterial({ alphaMap: fxTexture('scorch_01'), color: 0x2a1c12, transparent: true, opacity: 0, depthWrite: false }));
        crack.rotation.y = Math.random() * TAU;
        g.add(crack);
        for (let k = 0; k < 6; k++) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random()) * r * 0.9;
          const rock = new THREE.Mesh(this.rockGeo, this.stoneMat);
          rock.position.set(Math.cos(a) * d, 0.05, Math.sin(a) * d);
          rock.scale.setScalar(rnd(0.12, 0.25));
          rock.rotation.set(Math.random() * 3, Math.random() * 3, 0);
          g.add(rock);
        }
        break;
      }
      case 'E_DRAGON':
        g.userData.n = 0; // spikes are added along the line as it advances
        break;
      case 'E_BUBBLE': {
        g.add(new THREE.Mesh(this.sphereGeo, this.bubbleMat));
        const shine = new THREE.Sprite(this.shineMat);
        shine.position.set(-0.4, 0.45, 0.4);
        shine.scale.setScalar(0.45);
        g.add(shine);
        break;
      }
      case 'E_PRISON': {
        // Thủy Ngục: a ball of water holding the monsters. [0] pool under it, [1] outer shell,
        // [2] glossy inner shell, [3..5] bands of water running round it.
        const floor = new THREE.Mesh(this.discGeo, this.waterFloorMat);
        floor.position.y = 0.05;
        g.add(floor, new THREE.Mesh(this.sphereGeo, this.waterWallMat), new THREE.Mesh(this.sphereGeo, this.bubbleMat));
        for (let k = 0; k < 3; k++) g.add(new THREE.Mesh(this.ringGeo, this.waterRingMat));
        break;
      }
      case 'E_STORM': {
        // [0] shadow, [1] electric ring on the ground, [2] electric glow disc.
        g.add(new THREE.Mesh(this.discGeo, this.shadowMat));
        const ring = ownMesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        ring.position.y = 0.05;
        g.add(ring);
        const glow = ownMesh(this.planeGeo, new THREE.MeshBasicMaterial({ map: fxTexture('magic_01'), color: 0x5a9fff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.position.y = 0.04;
        g.add(glow);
        break;
      }
      case 'E_TEMPEST': {
        // [0] shadow, [1] outer funnel, [2] inner funnel (both turning, striped with wind).
        g.add(new THREE.Mesh(this.discGeo, this.shadowMat));
        const funnel = (top: number, bottom: number, color: number, opacity: number) => {
          const geo = new THREE.CylinderGeometry(top, bottom, TEMPEST_H, 28, 1, true).translate(0, TEMPEST_H / 2, 0);
          const map = windTexture();
          const shell = ownMesh(geo, new THREE.MeshBasicMaterial({ map, alphaMap: map, color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }), true);
          shell.userData.ownMap = true;
          return shell;
        };
        g.add(funnel(1, 0.22, 0xb8c4d4, 0.55), funnel(0.72, 0.12, 0xe8f2ff, 0.4));
        break;
      }
      case 'E_GHOST': {
        // A wraith: smoky body, glowing head, two bright eyes (faces +z = yaw).
        const body = new THREE.Sprite(this.ghostBodyMat);
        body.position.y = 1.05;
        body.scale.set(1.2, 1.7, 1);
        const head = new THREE.Sprite(this.ghostHeadMat);
        head.position.y = 1.85;
        head.scale.setScalar(0.9);
        g.add(body, head);
        for (const s of [-0.13, 0.13]) {
          const eye = new THREE.Sprite(this.ghostEyeMat);
          eye.position.set(s, 1.9, 0.32);
          eye.scale.setScalar(0.22);
          g.add(eye);
        }
        break;
      }
      case 'E_RIFT': {
        // A jagged ribbon on the ground from (x, z) to (x2, z2): bright core + wide glow.
        const dx = e.x2 - e.x;
        const dz = e.z2 - e.z;
        const len = Math.max(0.5, Math.hypot(dx, dz));
        const px = -dz / len;
        const pz = dx / len;
        const n = Math.max(4, Math.ceil(len / 0.6));
        const pts: Array<[number, number]> = [];
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const j = k === 0 || k === n ? 0 : (Math.random() - 0.5) * 0.7;
          pts.push([e.x + dx * t + px * j, e.z + dz * t + pz * j]);
        }
        const strip = (wide: number) => {
          const pos: number[] = [];
          const idx: number[] = [];
          pts.forEach(([x, z], k) => {
            const w = (0.05 + 0.2 * Math.sin((k / n) * Math.PI)) * wide;
            pos.push(x + px * w, 0, z + pz * w, x - px * w, 0, z - pz * w);
            if (k < n) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
          });
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          geo.setIndex(idx);
          return geo;
        };
        const add = (wide: number, color: number, opacity: number) =>
          ownMesh(strip(wide), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), true);
        const glow = add(3.5, 0x7a2aff, 0.45);
        const core = add(1, 0xf0d8ff, 1);
        glow.frustumCulled = core.frustumCulled = false;
        g.add(core, glow);
        g.userData.len = len;
        break;
      }
    }
    return g;
  }

  /** Per frame; returns true when handled. */
  animate(o: THREE.Object3D, e: ElementEffect, age: number, f: number, dt: number): boolean {
    if (!PERSISTENT.has(e.kind)) return ONE_SHOT.has(e.kind);
    const fx = this.fx;
    const r = e.y2 || 2;
    const life = Math.max(0.01, e.until - e.start);
    const left = life - age;
    switch (e.kind) {
      case 'E_FLAME': {
        // Flamethrower: a ±35° cone along yaw, flames from the hands spreading out and down.
        const len = e.y2 || 6;
        const sy = Math.sin(e.yaw);
        const cy = Math.cos(e.yaw);
        const mx = e.x + sy * 0.7;
        const mz = e.z + cy * 0.7;
        const n = Math.min(6, Math.floor(dt * 70 + Math.random()));
        for (let k = 0; k < n; k++) {
          const a = e.yaw + (Math.random() - 0.5) * 1.1;
          const lf = rnd(0.4, 0.55);
          const sp = (len / lf) * rnd(0.8, 1.05);
          fx.sprite({
            tex: FIRE_TEX(), color: FIRE(), pos: { x: mx, y: e.y + 1.2, z: mz },
            vel: { x: Math.sin(a) * sp, y: rnd(-1.6, 0.4), z: Math.cos(a) * sp }, life: lf, size: 0.4, size1: 2.6, spin: 3,
          });
        }
        // Bright core at the mouth.
        if (Math.random() < dt * 20) fx.sprite({ tex: 'light_01', color: 0xffd27a, pos: { x: mx + sy * 0.3, y: e.y + 1.2, z: mz + cy * 0.3 }, life: 0.12, size: 1.1, size1: 0.6 });
        // Smoke and embers at the tip.
        if (Math.random() < dt * 8) {
          const d = len * rnd(0.8, 1);
          const a = e.yaw + (Math.random() - 0.5) * 1.1;
          fx.sprite({ tex: 'smoke_01', color: 0x4a4048, pos: { x: e.x + Math.sin(a) * d, y: e.y + 0.8, z: e.z + Math.cos(a) * d }, vel: { x: sy * 1.5, y: 1.6, z: cy * 1.5 }, life: 1, size: 1.2, size1: 3, additive: false, opacity: 0.4, spin: 1 });
        }
        if (Math.random() < dt * 14) {
          const d = len * rnd(0.5, 0.95);
          const a = e.yaw + (Math.random() - 0.5) * 1.1;
          fx.sprite({ tex: 'spark_01', color: 0xffc23f, pos: { x: e.x + Math.sin(a) * d, y: e.y + 0.6, z: e.z + Math.cos(a) * d }, vel: { x: (Math.random() - 0.5) * 3, y: rnd(2, 4), z: (Math.random() - 0.5) * 3 }, gravity: 6, life: 0.6, size: 0.25, size1: 0.05 });
        }
        return true;
      }
      case 'E_LAVA': {
        const [ring, glow, crust] = o.children as THREE.Mesh[];
        const ringMat = ring!.material as THREE.MeshBasicMaterial;
        const glowMat = glow!.material as THREE.MeshBasicMaterial;
        const crustMat = crust!.material as THREE.MeshBasicMaterial;
        o.position.set(e.x, e.y + 0.05, e.z);
        if (age < 0.6) {
          // Warning: a pulsing red circle.
          const p = 0.5 + 0.5 * Math.sin(age * 28);
          ring!.visible = true;
          ring!.scale.setScalar(r * (0.95 + 0.05 * p));
          ringMat.opacity = 0.5 + 0.45 * p;
          glow!.scale.setScalar(r * 2.2);
          glowMat.opacity = 0.2 + 0.2 * p;
          return true;
        }
        if (!o.userData.erupted) {
          o.userData.erupted = true;
          if (age < 1.2) this.erupt(e.x, e.y, e.z, r);
          glowMat.color.setHex(0xff6a1a);
        }
        ring!.visible = false;
        const fade = Math.min(1, left / 0.5, (age - 0.6) / 0.15);
        glow!.scale.setScalar(r * 2.6);
        glowMat.opacity = Math.max(0, fade * (0.8 + Math.sin(age * 9) * 0.12));
        crust!.scale.setScalar(r * 2.1);
        crustMat.opacity = Math.max(0, fade * 0.75);
        // The column keeps spouting a moment, then the pool bubbles.
        if (age < 1) {
          const n = Math.min(5, Math.floor(dt * 70 + Math.random()));
          for (let k = 0; k < n; k++) {
            const a = Math.random() * TAU;
            const d = Math.random() * r * 0.45;
            fx.sprite({ tex: FIRE_TEX(), color: FIRE(), pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.3, z: e.z + Math.sin(a) * d }, vel: { x: Math.cos(a) * 0.8, y: rnd(7, 11), z: Math.sin(a) * 0.8 }, life: 0.5, size: 1.4, size1: 0.5, spin: 2 });
          }
        } else if (Math.random() < dt * 7 * fade) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random()) * r * 0.85;
          fx.sprite({ tex: Math.random() < 0.6 ? 'fire_01' : 'circle_01', color: Math.random() < 0.5 ? 0xff5a1a : 0xffa03a, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.15, z: e.z + Math.sin(a) * d }, vel: { x: 0, y: 1, z: 0 }, life: 0.45, size: 0.3, size1: 0.9 });
        }
        return true;
      }
      case 'E_VOLCANO': {
        const [crater, core, ring] = o.children as [THREE.Object3D, THREE.Mesh, THREE.Mesh];
        o.position.set(e.x, e.y, e.z);
        const k = Math.max(0.001, Math.min(1, age / 0.4, left / 0.5));
        crater.scale.set(1, k, 1);
        core.scale.setScalar(4.2 * k * (1 + Math.sin(age * 7) * 0.08));
        (core.material as THREE.MeshBasicMaterial).opacity = k;
        ring.scale.setScalar(r);
        ring.position.y = 0.06;
        (ring.material as THREE.MeshBasicMaterial).opacity = (0.22 + 0.1 * Math.sin(age * 4)) * k;
        // Smoke plume, fire spurts, embers.
        if (Math.random() < dt * 12) {
          fx.sprite({ tex: 'smoke_01', color: 0x3a3036, pos: { x: e.x + rnd(-0.4, 0.4), y: e.y + 1.3, z: e.z + rnd(-0.4, 0.4) }, vel: { x: rnd(-0.4, 0.4), y: 2.6, z: rnd(-0.4, 0.4) }, life: 1.7, size: 1.3, size1: 4.2, additive: false, opacity: 0.6, spin: 0.8 });
        }
        if (Math.random() < dt * 9) {
          const a = Math.random() * TAU;
          fx.sprite({ tex: FIRE_TEX(), color: FIRE(), pos: { x: e.x + Math.cos(a) * 0.5, y: e.y + 0.6, z: e.z + Math.sin(a) * 0.5 }, vel: { x: Math.cos(a), y: rnd(4, 8), z: Math.sin(a) }, life: 0.5, size: 1.3, size1: 0.4, spin: 2 });
        }
        if (Math.random() < dt * 10) {
          const a = Math.random() * TAU;
          fx.sprite({ tex: 'spark_01', color: 0xffa03a, pos: { x: e.x, y: e.y + 1, z: e.z }, vel: { x: Math.cos(a) * 2.5, y: rnd(5, 8), z: Math.sin(a) * 2.5 }, gravity: 9, life: 1.1, size: 0.35, size1: 0.1 });
        }
        return true;
      }
      case 'E_RUBBLE': {
        o.position.set(e.x, e.y + 0.04, e.z);
        const fade = Math.max(0, Math.min(1, age / 0.25, left / 0.5));
        const crack = o.children[0] as THREE.Mesh;
        crack.scale.setScalar(r * 2.3);
        (crack.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
        for (let k = 1; k < o.children.length; k++) o.children[k]!.visible = fade > 0.3;
        if (Math.random() < dt * 4) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random()) * r;
          fx.sprite({ tex: 'smoke_01', color: 0x9a8a72, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.2, z: e.z + Math.sin(a) * d }, vel: { x: 0, y: 0.6, z: 0 }, life: 0.9, size: 0.6, size1: 1.6, additive: false, opacity: 0.45, spin: 1 });
        }
        if (fade > 0.5 && Math.random() < dt * 1.5) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random()) * r * 0.8;
          const from = new THREE.Vector3(e.x + Math.cos(a) * d, e.y + 0.1, e.z + Math.sin(a) * d);
          const to = from.clone().add(new THREE.Vector3(rnd(-0.8, 0.8), 0, rnd(-0.8, 0.8)));
          const rock = new THREE.Mesh(this.rockGeo, this.stoneMat);
          rock.scale.setScalar(rnd(0.08, 0.14));
          fx.lob(rock, from, to, 0.4, 0.7);
        }
        return true;
      }
      case 'E_DRAGON': {
        // Rock spikes burst up one after another along the line; a ring of spikes at the end.
        const dx = e.x2 - e.x;
        const dz = e.z2 - e.z;
        const len = Math.max(0.5, Math.hypot(dx, dz));
        const px = -dz / len;
        const pz = dx / len;
        const N = Math.max(4, Math.round(len / 0.9));
        const ud = o.userData as { n: number; ring?: boolean };
        const want = Math.min(N, Math.floor(N * Math.min(1, age / 0.75)) + 1);
        while (ud.n < want) {
          const t = (ud.n + 0.5) / N;
          const j = (Math.random() - 0.5) * 0.9;
          const x = e.x + dx * t + px * j;
          const z = e.z + dz * t + pz * j;
          const spike = new THREE.Mesh(this.spikeGeo, this.stoneMat);
          spike.position.set(x, e.y - 0.1, z);
          spike.rotation.set(rnd(-0.3, 0.3), Math.random() * TAU, rnd(-0.3, 0.3));
          spike.userData.h = rnd(1.3, 2.1) * (0.75 + 0.5 * t);
          spike.userData.w = rnd(0.9, 1.4);
          spike.userData.born = age;
          spike.scale.set(0.01, 0.01, 0.01);
          spike.castShadow = true;
          o.add(spike);
          fx.smoke({ x, y: e.y + 0.3, z }, 1.1, 2);
          fx.sparks({ x, y: e.y + 0.3, z }, 0xc9a27e, 3, 4);
          ud.n++;
        }
        const sink = f > 0.8 ? Math.max(0.01, (1 - f) / 0.2) : 1;
        for (const c of o.children) {
          const k = Math.max(0.01, Math.min(1, (age - (c.userData.born as number)) / 0.1)) * sink;
          const w = c.userData.w as number;
          c.scale.set(w * Math.min(1, k * 2), (c.userData.h as number) * k, w * Math.min(1, k * 2));
        }
        if (!ud.ring && age >= 0.75) {
          ud.ring = true;
          this.spikeRing(e.x2, e.y, e.z2, r);
        }
        return true;
      }
      case 'E_BUBBLE': {
        const ud = o.userData as { popped?: boolean; x?: number; y?: number; z?: number; r?: number };
        if (ud.popped) return true;
        const cy = e.y + r * 0.75;
        o.position.set(e.x, cy, e.z);
        ud.x = e.x;
        ud.y = cy;
        ud.z = e.z;
        ud.r = r;
        const w = Math.sin(age * 6) * 0.05;
        const grow = Math.min(1, age / 0.2);
        o.scale.set(r * grow * (1 + w), r * grow * (1 - w), r * grow * (1 + w));
        if (Math.random() < dt * 6) {
          fx.sprite({ tex: 'circle_01', color: 0xbfe8ff, pos: { x: e.x + rnd(-0.5, 0.5) * r, y: cy - r * 0.5, z: e.z + rnd(-0.5, 0.5) * r }, vel: { x: 0, y: 1.2, z: 0 }, life: 0.6, size: 0.12, size1: 0.3 });
        }
        if (f >= 0.985) {
          ud.popped = true;
          o.visible = false;
          this.splash(e.x, cy, e.z, r, false);
        }
        return true;
      }
      case 'E_PRISON': {
        const ud = o.userData as { popped?: boolean; x?: number; y?: number; z?: number; r?: number };
        if (ud.popped) return true;
        o.position.set(e.x, e.y, e.z);
        ud.x = e.x;
        ud.y = e.y;
        ud.z = e.z;
        ud.r = r;
        // The ball swells up out of the ground, wobbling like water.
        const grow = Math.min(1, age / 0.35);
        const R = r * PRISON_BALL * grow;
        const cy = r * PRISON_BALL * PRISON_LIFT;
        const w = Math.sin(age * 5) * 0.03;
        o.children[0]!.scale.setScalar(R * 0.95);
        for (let k = 1; k <= 2; k++) {
          const ball = o.children[k]!;
          ball.position.y = cy * grow;
          const s = R * (k === 1 ? 1 : 0.95);
          ball.scale.set(s * (1 + w), s * (1 - w), s * (1 + w));
          ball.rotation.y = age * (k === 1 ? 0.8 : -1.2);
        }
        for (let k = 0; k < 3; k++) {
          const band = o.children[3 + k]!;
          band.position.y = cy * grow;
          band.scale.setScalar(R * (1.02 + k * 0.015));
          band.rotation.set(0.45 + k * 0.7, age * (1.2 + k * 0.5), k * 1.1);
        }
        // Water streaming round the surface, bubbles rising inside.
        const n = Math.min(5, Math.floor(dt * 50 + Math.random()));
        for (let k = 0; k < n; k++) {
          const lon = age * 3 + Math.random() * TAU;
          const lat = rnd(-0.5, 1.2);
          const cl = Math.cos(lat);
          const px = e.x + Math.cos(lon) * cl * R;
          const py = e.y + cy + Math.sin(lat) * R;
          if (py < e.y + 0.1) continue;
          fx.sprite({ tex: Math.random() < 0.5 ? 'twirl_01' : 'smoke_01', color: 0x8fd8ff, pos: { x: px, y: py, z: e.z + Math.sin(lon) * cl * R }, vel: { x: -Math.sin(lon) * 4 * cl, y: 0.3, z: Math.cos(lon) * 4 * cl }, life: 0.5, size: 1.1, size1: 0.5, spin: 4, additive: false, opacity: 0.45 });
        }
        if (Math.random() < dt * 18) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random()) * R * 0.75;
          fx.sprite({ tex: 'circle_01', color: 0xdff4ff, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.3, z: e.z + Math.sin(a) * d }, vel: { x: 0, y: rnd(1.5, 3), z: 0 }, life: 1.2, size: 0.15, size1: 0.45 });
        }
        if (f >= 0.97) {
          ud.popped = true;
          o.visible = false;
          this.splash(e.x, e.y + 1, e.z, r, true);
          // The ball bursts: water flung out from its middle.
          for (let k = 0; k < 18; k++) {
            const a = (k / 18) * TAU;
            const sp = rnd(4, 8);
            fx.sprite({ tex: 'circle_01', color: 0xbfe8ff, pos: { x: e.x, y: e.y + cy, z: e.z }, vel: { x: Math.cos(a) * sp, y: rnd(1, 5), z: Math.sin(a) * sp }, gravity: 14, life: 0.8, size: 0.45, size1: 0.15 });
          }
        }
        return true;
      }
      case 'E_STORM': {
        // A low, turning thundercloud: lightning runs through it, sparks crawl on the ground.
        o.position.set(e.x, e.y + 0.05, e.z);
        const grow = Math.min(1, age / 0.4, left / 0.4 + 0.1);
        o.children[0]!.scale.setScalar(r * grow);
        const ring = o.children[1] as THREE.Mesh;
        ring.scale.setScalar(r * grow);
        (ring.material as THREE.MeshBasicMaterial).opacity = (0.45 + Math.random() * 0.3) * grow;
        const glow = o.children[2] as THREE.Mesh;
        glow.scale.setScalar(r * 2 * grow);
        glow.rotation.y = age * 0.6;
        (glow.material as THREE.MeshBasicMaterial).opacity = (0.18 + Math.sin(age * 9) * 0.06) * grow;
        const top = e.y + 4.5;
        // Clouds circling.
        const m = Math.min(3, Math.floor(dt * 20 + Math.random()));
        for (let k = 0; k < m; k++) {
          const a = age * 0.8 + Math.random() * TAU;
          const d = rnd(0.3, 0.9) * r;
          fx.sprite({ tex: 'smoke_01', color: Math.random() < 0.5 ? 0x22243a : 0x3a4060, pos: { x: e.x + Math.cos(a) * d, y: top + rnd(-0.3, 0.5), z: e.z + Math.sin(a) * d }, vel: { x: -Math.sin(a) * 2.5, y: 0, z: Math.cos(a) * 2.5 }, life: 1, size: 3, size1: 4, additive: false, opacity: 0.8, spin: 0.5 });
        }
        // Lightning running sideways inside the cloud.
        if (Math.random() < dt * 4) {
          const a = Math.random() * TAU;
          let cur = new THREE.Vector3(e.x + Math.cos(a) * r * 0.6, top, e.z + Math.sin(a) * r * 0.6);
          for (let k = 0; k < 4; k++) {
            const b = a + Math.PI + rnd(-0.8, 0.8);
            const next = cur.clone().add(new THREE.Vector3(Math.cos(b) * r * 0.3, rnd(-0.3, 0.3), Math.sin(b) * r * 0.3));
            fx.beam(cur, next, k % 2 ? 0xffffff : 0x9fd8ff, 0.6, 0.15);
            cur = next;
          }
          fx.sprite({ tex: 'light_01', color: 0xbfd8ff, pos: cur, life: 0.15, size: 5, size1: 6.5, opacity: 0.8 });
        }
        // Sparks crawling over the ground.
        if (Math.random() < dt * 6) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random()) * r;
          const p = new THREE.Vector3(e.x + Math.cos(a) * d, e.y + 0.08, e.z + Math.sin(a) * d);
          fx.beam(p, p.clone().add(new THREE.Vector3(rnd(-0.8, 0.8), 0, rnd(-0.8, 0.8))), 0x9fd8ff, 0.3, 0.15);
        }
        return true;
      }
      case 'E_TEMPEST': {
        // Bão Táp: a huge dark tornado with debris and lightning inside.
        o.position.set(e.x, e.y + 0.05, e.z);
        o.children[0]!.scale.setScalar(r * 0.8 * Math.min(1, age / 0.5));
        const H = 9;
        const grow = Math.min(1, age / 0.5, left / 0.4 + 0.2);
        // The funnel itself: two turning shells, wind streaks scrolling up them.
        for (let k = 1; k <= 2; k++) {
          const shell = o.children[k] as THREE.Mesh;
          const wide = r * 0.8 * Math.max(0.05, grow);
          shell.scale.set(wide, Math.max(0.05, grow), wide);
          shell.rotation.y += dt * (k === 1 ? 4 : -6.5);
          const mat = shell.material as THREE.MeshBasicMaterial;
          mat.map!.offset.y -= dt * (k === 1 ? 0.5 : 0.9);
          mat.opacity = (k === 1 ? 0.5 : 0.35) * Math.min(1, grow * 1.5);
        }
        for (let k = 0; k < 6; k++) {
          if (Math.random() > dt * 40) continue;
          const a = age * 5 + Math.random() * TAU;
          const h = Math.random() * H * grow;
          const rr = (0.8 + (h / H) * r * 0.75) * grow;
          fx.sprite({ tex: Math.random() < 0.5 ? 'twirl_01' : 'smoke_01', color: Math.random() < 0.5 ? 0x8a96a8 : 0x5a6474, pos: { x: e.x + Math.cos(a) * rr, y: e.y + h, z: e.z + Math.sin(a) * rr }, vel: { x: -Math.sin(a) * 5, y: 1, z: Math.cos(a) * 5 }, life: 0.55, size: 2 + h * 0.25, size1: 1, spin: 6, opacity: 0.75, additive: false });
          // Debris: dirt, stones and leaves.
          const da = a + 1.5;
          const dr = rr * 0.9;
          fx.sprite({ tex: 'spark_01', color: Math.random() < 0.5 ? 0x6a5a48 : 0x7bd36a, pos: { x: e.x + Math.cos(da) * dr, y: e.y + h, z: e.z + Math.sin(da) * dr }, vel: { x: -Math.sin(da) * 7, y: 2.5, z: Math.cos(da) * 7 }, life: 0.5, size: 0.35, size1: 0.15 });
        }
        if (Math.random() < dt * 10) {
          // Dust whipped up at the base.
          const a = Math.random() * TAU;
          fx.sprite({ tex: 'smoke_01', color: 0x9a8a72, pos: { x: e.x + Math.cos(a) * r * 0.6, y: e.y + 0.3, z: e.z + Math.sin(a) * r * 0.6 }, vel: { x: -Math.sin(a) * 3, y: 0.8, z: Math.cos(a) * 3 }, life: 0.9, size: 1.5, size1: 3, additive: false, opacity: 0.5, spin: 2 });
        }
        if (Math.random() < dt * 1.6) {
          // Lightning flicker inside the funnel.
          let cur = new THREE.Vector3(e.x + rnd(-1, 1) * r * 0.3, e.y + rnd(4, H), e.z + rnd(-1, 1) * r * 0.3);
          for (let k = 0; k < 3; k++) {
            const next = cur.clone().add(new THREE.Vector3(rnd(-1.2, 1.2), -rnd(0.8, 1.6), rnd(-1.2, 1.2)));
            fx.beam(cur, next, 0xbfe8ff, 0.5, 0.18);
            cur = next;
          }
          fx.sprite({ tex: 'light_01', color: 0xbfe8ff, pos: cur, life: 0.15, size: 4, size1: 5 });
        }
        return true;
      }
      case 'E_GHOST': {
        // Glides after the server position, bobbing, a smoky tail behind it.
        if (age < 0.05 || !o.userData.placed) {
          o.userData.placed = true;
          o.position.set(e.x, e.y, e.z);
        }
        const k = Math.min(1, dt * 10);
        o.position.x += (e.x - o.position.x) * k;
        o.position.z += (e.z - o.position.z) * k;
        o.position.y = e.y + 0.25 + Math.sin(age * 3) * 0.12;
        o.rotation.y = e.yaw;
        const s = Math.max(0.01, Math.min(1, age * 3, left / 0.3));
        o.scale.setScalar(s);
        if (Math.random() < dt * 24) {
          const bx = -Math.sin(e.yaw) * 0.3;
          const bz = -Math.cos(e.yaw) * 0.3;
          fx.sprite({ tex: 'smoke_01', color: Math.random() < 0.5 ? 0x6a3aff : 0x9a6aff, pos: { x: o.position.x + bx, y: o.position.y + 0.5, z: o.position.z + bz }, vel: { x: bx * 2, y: -0.2, z: bz * 2 }, life: 0.6, size: 0.9 * s, size1: 0.2, opacity: 0.8, spin: 2 });
        }
        return true;
      }
      case 'E_RIFT': {
        const [core, glow] = o.children as THREE.Mesh[];
        o.position.y = e.y + 0.06;
        const fade = Math.max(0, Math.min(1, age / 0.12) * (f > 0.75 ? (1 - f) / 0.25 : 1));
        (core!.material as THREE.MeshBasicMaterial).opacity = fade * (0.8 + Math.sin(age * 22) * 0.2);
        (glow!.material as THREE.MeshBasicMaterial).opacity = fade * (0.4 + Math.sin(age * 9) * 0.1);
        const len = o.userData.len as number;
        if (Math.random() < dt * (8 + len * 3) * fade) {
          const t = Math.random();
          fx.sprite({ tex: Math.random() < 0.8 ? 'spark_01' : 'magic_01', color: Math.random() < 0.5 ? 0xc08aff : 0x8a3aff, pos: { x: e.x + (e.x2 - e.x) * t, y: e.y + 0.1, z: e.z + (e.z2 - e.z) * t }, vel: { x: 0, y: rnd(1.5, 3), z: 0 }, life: 0.6, size: 0.35, size1: 0.05, spin: 3 });
        }
        return true;
      }
    }
    return true;
  }

  /** The effect left the synced list: pop what did not get to pop, free its materials. */
  release(o: THREE.Object3D, kind: string): void {
    if (kind === 'E_BUBBLE' || kind === 'E_PRISON') {
      const ud = o.userData as { popped?: boolean; x?: number; y?: number; z?: number; r?: number };
      if (!ud.popped && ud.x !== undefined) {
        ud.popped = true;
        this.splash(ud.x, ud.y!, ud.z!, ud.r!, kind === 'E_PRISON');
      }
    } else if (kind === 'E_GHOST' && o.userData.placed) {
      this.fx.sprite({ tex: 'magic_01', color: 0x8a5aff, pos: { x: o.position.x, y: o.position.y + 1.2, z: o.position.z }, life: 0.4, size: 1.6, size1: 0.2, spin: 4 });
    }
    this.freeOwned(o);
  }

  // --- one-shot --------------------------------------------------------------------------------

  burst(e: ElementEffect, localId: string): void {
    this.localId = localId;
    const fx = this.fx;
    switch (e.kind) {
      case 'E_VOLCANO':
        fx.sprite({ tex: 'light_01', color: 0xff6a1a, pos: { x: e.x, y: e.y + 1, z: e.z }, life: 0.4, size: 6, size1: 2 });
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU;
          fx.smoke({ x: e.x + Math.cos(a) * 1.8, y: e.y + 0.3, z: e.z + Math.sin(a) * 1.8 }, 1.5, 1);
        }
        if (this.nearLocal(e.x, e.z, 14)) shake(0.25);
        break;
      case 'E_PRISON':
        fx.decal('circle_01', 0x8fd8ff, { x: e.x, y: e.y + 0.1, z: e.z }, 0, 0, 1, (e.y2 || 6) * 2.2, 0.5);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * TAU;
          fx.sprite({ tex: 'smoke_01', color: 0x6fc8ff, pos: { x: e.x + Math.cos(a) * (e.y2 || 6), y: e.y + 0.4, z: e.z + Math.sin(a) * (e.y2 || 6) }, vel: { x: 0, y: 3, z: 0 }, life: 0.6, size: 1.2, size1: 2.4, additive: false, opacity: 0.6 });
        }
        break;
      case 'E_TEMPEST':
      case 'E_STORM':
        if (this.nearLocal(e.x, e.z, 16)) shake(0.15);
        break;
      case 'E_GHOST':
        fx.sprite({ tex: 'magic_01', color: 0x8a5aff, pos: { x: e.x, y: e.y + 1.2, z: e.z }, life: 0.5, size: 0.3, size1: 2.2, spin: -4 });
        fx.decal('circle_01', 0x8a5aff, { x: e.x, y: e.y + 0.1, z: e.z }, 0, 0, 0.4, 2.6, 0.5);
        break;
      case 'E_DRAGON':
        if (this.nearLocal(e.x, e.z, 18) || this.nearLocal(e.x2, e.z2, 14)) shake(0.3);
        break;
      case 'E_LAVA_BOMB': {
        const from = new THREE.Vector3(e.x, e.y + 1.2, e.z);
        const to = new THREE.Vector3(e.x2, e.y + 0.3, e.z2);
        const dist = from.distanceTo(to);
        const rock = new THREE.Mesh(this.rockGeo, this.moltenMat);
        rock.scale.setScalar(0.4);
        const glow = new THREE.Sprite(this.glowMat);
        glow.scale.setScalar(4); // inside the rock's scale → ~1.6 m
        rock.add(glow);
        // Fire trail riding the rock.
        fx.custom(new THREE.Object3D(), 0.6, (_f, dt) => {
          if (Math.random() < dt * 40) fx.sprite({ tex: FIRE_TEX(), color: FIRE(), pos: rock.position, life: 0.35, size: 0.8, size1: 0.2, spin: 3 });
        });
        fx.lob(rock, from, to, 0.6, Math.min(8, 2 + dist * 0.4), () => {
          const c = { x: e.x2, y: e.y + 0.5, z: e.z2 };
          fx.sprite({ tex: 'light_01', color: 0xffc23f, pos: c, life: 0.3, size: 4.5, size1: 1.5 });
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * TAU;
            const sp = rnd(3, 5);
            fx.sprite({ tex: FIRE_TEX(), color: FIRE(), pos: c, vel: { x: Math.cos(a) * sp, y: rnd(1.5, 4), z: Math.sin(a) * sp }, life: 0.5, size: 1, size1: 2, spin: 3 });
          }
          fx.sparks(c, 0xffa03a, 8, 5);
          fx.smoke(c, 1.6, 3);
          fx.decal('scorch_01', 0x2a1a10, { x: e.x2, y: e.y + 0.05, z: e.z2 }, Math.random() * 6, 0, 2.6, 3, 1.6, false, 0.7);
          if (this.nearLocal(e.x2, e.z2, 7)) shake(0.15);
          audio.play('rumble', 0.12);
        });
        break;
      }
      case 'E_GUST': {
        // A cone of wind: a swept arc, streaks flying along, leaves tumbling.
        const dx = e.x2 - e.x;
        const dz = e.z2 - e.z;
        const len = Math.max(1, Math.hypot(dx, dz));
        const yaw = Math.atan2(dx, dz);
        const y = e.y + 0.8;
        fx.arc({ x: e.x, y: e.y + 0.3, z: e.z }, yaw, 0.6, len, 0.55, 0, 0xdff8ff, 0.3, true);
        for (let k = 0; k < 14; k++) {
          const a = yaw + (Math.random() - 0.5) * 1;
          const sp = (len / 0.45) * rnd(0.7, 1);
          fx.sprite({ tex: k % 2 ? 'twirl_01' : 'smoke_01', color: k % 3 ? 0xdff8ff : 0x9fe8ff, pos: { x: e.x + Math.sin(yaw) * 0.6, y: y + rnd(-0.3, 0.6), z: e.z + Math.cos(yaw) * 0.6 }, vel: { x: Math.sin(a) * sp, y: rnd(0, 1), z: Math.cos(a) * sp }, life: 0.45, size: 0.5, size1: 2.2, spin: 6, additive: false, opacity: 0.6 });
        }
        for (let k = 0; k < 4; k++) {
          const a = yaw + (Math.random() - 0.5) * 0.8;
          const from = new THREE.Vector3(e.x + Math.sin(a) * 0.6, y + rnd(-0.3, 0.5), e.z + Math.cos(a) * 0.6);
          const to = new THREE.Vector3(e.x + Math.sin(a) * len, from.y, e.z + Math.cos(a) * len);
          fx.streak('trace_01', 0xeaffff, from, to, 30, 2, 0.12);
        }
        for (let k = 0; k < 8; k++) {
          const a = yaw + (Math.random() - 0.5) * 1;
          const sp = rnd(6, 11);
          fx.sprite({ tex: 'spark_01', color: Math.random() < 0.5 ? 0x7bd36a : 0xb0e070, pos: { x: e.x, y: y, z: e.z }, vel: { x: Math.sin(a) * sp, y: rnd(1, 3), z: Math.cos(a) * sp }, gravity: 4, life: 0.6, size: 0.3, size1: 0.15, spin: 8 });
        }
        break;
      }
      case 'E_GHOST_HIT': {
        const from = new THREE.Vector3(e.x, e.y + 1.4, e.z);
        const to = new THREE.Vector3(e.x2, e.y + 1, e.z2);
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        fx.streak('trace_01', 0xb07dff, from, to, 40, 1.6, 0.4, () => {
          fx.decal('slash_01', 0xc08aff, to, yaw + Math.PI / 2, 1.2, 1.2, 1.8, 0.2);
          fx.sparks(to, 0xc08aff, 5, 3);
        }, 0.8);
        break;
      }
      case 'E_BURST':
        this.elementBurst(e);
        break;
      case 'E_TOSS': {
        fx.smoke({ x: e.x, y: e.y + 0.2, z: e.z }, 1.2, 3);
        fx.sparks({ x: e.x, y: e.y + 0.3, z: e.z }, 0xa08a70, 5, 4);
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * TAU;
          const rock = new THREE.Mesh(this.rockGeo, this.stoneMat);
          rock.scale.setScalar(rnd(0.1, 0.16));
          const from = new THREE.Vector3(e.x, e.y + 0.2, e.z);
          fx.lob(rock, from, from.clone().add(new THREE.Vector3(Math.cos(a) * rnd(1, 1.6), 0, Math.sin(a) * rnd(1, 1.6))), 0.45, 1);
        }
        break;
      }
      case 'E_IMMUNE': {
        // A golden ring rising around the monster.
        const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
        const ring = new THREE.Mesh(this.ringGeo, mat);
        fx.custom(ring, 0.8, (f) => {
          ring.position.set(e.x, e.y + 0.1 + f * 2.2, e.z);
          ring.scale.setScalar(1.2 - f * 0.4);
          mat.opacity = 1 - f * f;
        }, () => mat.dispose());
        fx.sprite({ tex: 'star_01', color: 0xffe9a0, pos: { x: e.x, y: e.y + 1.2, z: e.z }, life: 0.35, size: 1.8, size1: 0.4 });
        break;
      }
      case 'E_ULT':
        this.ultName(e);
        break;
    }
  }

  /** Lava column bursting out of the ground. */
  private erupt(x: number, y: number, z: number, r: number): void {
    const fx = this.fx;
    fx.sprite({ tex: 'light_01', color: 0xffa03a, pos: { x, y: y + 1, z }, life: 0.35, size: r * 3, size1: r });
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * TAU;
      const sp = rnd(0.5, 2.5);
      fx.sprite({ tex: FIRE_TEX(), color: FIRE(), pos: { x, y: y + 0.3, z }, vel: { x: Math.cos(a) * sp, y: rnd(8, 13), z: Math.sin(a) * sp }, gravity: 6, life: 0.7, size: 1.6, size1: 0.6, spin: 2 });
    }
    fx.sparks({ x, y: y + 0.5, z }, 0xffa03a, 10, 7);
    fx.smoke({ x, y: y + 0.4, z }, 1.8, 4);
    fx.decal('circle_01', 0xff6a1a, { x, y: y + 0.1, z }, 0, 0, 0.6, r * 2.4, 0.4);
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * TAU;
      const d = r * rnd(1.4, 2.4);
      const rock = new THREE.Mesh(this.rockGeo, this.moltenMat);
      rock.scale.setScalar(rnd(0.18, 0.3));
      const to = new THREE.Vector3(x + Math.cos(a) * d, y + 0.1, z + Math.sin(a) * d);
      fx.lob(rock, new THREE.Vector3(x, y + 0.5, z), to, 0.7, 3, () => fx.sparks(to, 0xff7a2f, 4, 3));
    }
    if (this.nearLocal(x, z, r + 5)) shake(0.18);
  }

  /** Địa Long's end: a ring of rock spikes and a shock ring. */
  private spikeRing(x: number, y: number, z: number, r: number): void {
    const fx = this.fx;
    const g = new THREE.Group();
    g.position.set(x, y - 0.1, z);
    const add = (n: number, rr: number, h: number) => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + Math.random() * 0.2;
        const pivot = new THREE.Object3D();
        pivot.position.set(Math.sin(a) * rr, 0, Math.cos(a) * rr);
        pivot.rotation.y = a;
        const spike = new THREE.Mesh(this.spikeGeo, this.stoneMat);
        spike.rotation.x = rnd(0.25, 0.45); // tilted outward
        spike.userData.h = h * rnd(0.8, 1.2);
        spike.userData.w = rnd(1, 1.4);
        spike.castShadow = true;
        pivot.add(spike);
        g.add(pivot);
      }
    };
    add(Math.max(10, Math.round(r * 2.4)), r, 2);
    add(7, r * 0.5, 1.4);
    fx.custom(g, 1.4, (f) => {
      const k = Math.max(0.01, Math.min(1, f / 0.08, (1 - f) / 0.25));
      for (const p of g.children) {
        const s = p.children[0]!;
        const w = s.userData.w as number;
        s.scale.set(w * Math.min(1, k * 2), (s.userData.h as number) * k, w * Math.min(1, k * 2));
      }
    });
    fx.decal('circle_01', 0xffa040, { x, y: y + 0.1, z }, 0, 0, 1, r * 2.4, 0.5);
    fx.decal('scorch_01', 0x2a1a10, { x, y: y + 0.05, z }, Math.random() * 6, 0, r * 0.9, r * 1.1, 1.5, false, 0.7);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      fx.smoke({ x: x + Math.cos(a) * r * 0.6, y: y + 0.3, z: z + Math.sin(a) * r * 0.6 }, 1.4, 1);
    }
    fx.sparks({ x, y: y + 0.4, z }, 0xc9a27e, 10, 6);
    if (this.nearLocal(x, z, r + 8)) shake(0.4);
  }

  /** Water bursting: a bubble popping or the prison collapsing. */
  private splash(x: number, y: number, z: number, r: number, big: boolean): void {
    const fx = this.fx;
    const n = big ? 26 : 12;
    fx.decal('circle_01', 0x8fd8ff, { x, y: big ? y - 0.9 : Math.max(0.08, y - r), z }, 0, 0, 0.5, r * (big ? 2.6 : 3), 0.45);
    fx.sprite({ tex: 'star_01', color: 0xdff8ff, pos: { x, y, z }, life: 0.25, size: r * 1.5, size1: r * 0.4 });
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + Math.random() * 0.3;
      const sp = rnd(2.5, 5) * (big ? 1.4 : 1);
      fx.sprite({ tex: 'circle_01', color: 0xbfe8ff, pos: { x: x + Math.cos(a) * r * 0.6, y, z: z + Math.sin(a) * r * 0.6 }, vel: { x: Math.cos(a) * sp, y: rnd(2, 5), z: Math.sin(a) * sp }, gravity: 14, life: 0.6, size: 0.3, size1: 0.1 });
    }
    for (let k = 0; k < (big ? 10 : 4); k++) {
      const a = Math.random() * TAU;
      fx.sprite({ tex: 'smoke_01', color: 0x6fc8ff, pos: { x: x + Math.cos(a) * r * 0.5, y, z: z + Math.sin(a) * r * 0.5 }, vel: { x: Math.cos(a) * 2, y: 1.5, z: Math.sin(a) * 2 }, life: 0.6, size: r * 0.5, size1: r, additive: false, opacity: 0.55, spin: 1 });
    }
    audio.play(big ? 'rumble' : 'hit', big ? 0.3 : 0.12);
    if (big && this.nearLocal(x, z, r + 6)) shake(0.2);
  }

  /** E_BURST: an explosion / shatter / shock in the element's look. */
  private elementBurst(e: ElementEffect): void {
    const fx = this.fx;
    const r = e.y2 || 2;
    const c = { x: e.x, y: e.y + 0.5, z: e.z };
    const floor = { x: e.x, y: e.y + 0.1, z: e.z };
    const el = elementFromCode(e.y1);
    const near = this.nearLocal(e.x, e.z, r + 5);
    const radial = (n: number, make: (a: number) => void) => {
      for (let k = 0; k < n; k++) make((k / n) * TAU + Math.random() * 0.3);
    };
    switch (el) {
      case 'EARTH':
        fx.decal('circle_01', 0xc9a27e, floor, 0, 0, 0.6, r * 2.2, 0.4);
        fx.decal('scorch_01', 0x3a2a1a, { x: e.x, y: e.y + 0.05, z: e.z }, Math.random() * 6, 0, r, r * 1.2, 1.4, false, 0.6);
        radial(8, (a) => fx.smoke({ x: e.x + Math.cos(a) * r * 0.5, y: e.y + 0.3, z: e.z + Math.sin(a) * r * 0.5 }, 1.2, 1));
        fx.sparks(c, 0xc9a27e, 10, 6);
        radial(4, (a) => {
          const rock = new THREE.Mesh(this.rockGeo, this.stoneMat);
          rock.scale.setScalar(rnd(0.12, 0.2));
          fx.lob(rock, new THREE.Vector3(c.x, c.y, c.z), new THREE.Vector3(e.x + Math.cos(a) * r, e.y + 0.1, e.z + Math.sin(a) * r), 0.5, 1.5);
        });
        if (near) shake(0.15);
        break;
      case 'FIRE':
        fx.sprite({ tex: 'light_01', color: 0xffc23f, pos: c, life: 0.35, size: r * 2.5, size1: r });
        radial(12, (a) => {
          const sp = rnd(1.5, 2.5) * r;
          fx.sprite({ tex: FIRE_TEX(), color: FIRE(), pos: c, vel: { x: Math.cos(a) * sp, y: rnd(1.5, 4), z: Math.sin(a) * sp }, life: 0.5, size: 1.1, size1: 2.4, spin: 3 });
        });
        fx.smoke(c, r, 4);
        fx.decal('scorch_01', 0x2a1a10, { x: e.x, y: e.y + 0.05, z: e.z }, Math.random() * 6, 0, r * 1.6, r * 1.8, 1.6, false, 0.7);
        if (near) shake(0.2);
        break;
      case 'WATER':
        this.splash(e.x, e.y + 0.6, e.z, r * 0.6, false);
        fx.decal('circle_01', 0x3a9fff, floor, 0, 0, 0.6, r * 2.2, 0.45);
        break;
      case 'THUNDER':
        fx.sprite({ tex: 'light_01', color: 0xfff27a, pos: c, life: 0.25, size: r * 3, size1: r });
        fx.sparks(c, 0xfff27a, 12, 6);
        radial(5, (a) => {
          const from = new THREE.Vector3(c.x, c.y, c.z);
          const mid = from.clone().add(new THREE.Vector3(Math.cos(a) * r * 0.5, rnd(-0.2, 0.4), Math.sin(a) * r * 0.5));
          fx.beam(from, mid, 0xfff27a, 0.5, 0.2);
          fx.beam(mid, mid.clone().add(new THREE.Vector3(Math.cos(a + 0.5) * r * 0.5, -0.3, Math.sin(a + 0.5) * r * 0.5)), 0x9fd8ff, 0.4, 0.2);
        });
        fx.decal('circle_01', 0xfff27a, floor, 0, 0, 0.6, r * 2.2, 0.35);
        if (near) shake(0.12);
        break;
      case 'WIND':
        fx.decal('twirl_01', 0xdff8ff, { x: e.x, y: e.y + 0.4, z: e.z }, 0, 0, 1, r * 2.4, 0.5, true, 0.8);
        fx.decal('circle_01', 0xffffff, floor, 0, 0, 0.6, r * 2.2, 0.4);
        radial(12, (a) => fx.sprite({ tex: 'smoke_01', color: 0xdff8ff, pos: c, vel: { x: Math.cos(a) * r * 3, y: 1, z: Math.sin(a) * r * 3 }, life: 0.4, size: 0.8, size1: 0.2, spin: 6, additive: false, opacity: 0.7 }));
        break;
      case 'DARK':
        fx.sprite({ tex: 'magic_01', color: 0x7a4aff, pos: c, life: 0.6, size: 1, size1: r * 2.5, spin: 2, opacity: 0.8 });
        radial(10, (a) => fx.sprite({ tex: 'smoke_01', color: 0x24143a, pos: c, vel: { x: Math.cos(a) * r, y: 0.6, z: Math.sin(a) * r }, life: 0.9, size: 1.2, size1: 2.6, additive: false, opacity: 0.75, spin: 1 }));
        break;
      case 'SWAP':
        fx.decal('magic_01', 0xd27dff, floor, Math.random() * 6, 0, 0.5, r * 2.2, 0.5);
        fx.sprite({ tex: 'twirl_01', color: 0xd27dff, pos: c, life: 0.5, size: r * 2, size1: 0.3, spin: 8 });
        fx.sparks(c, 0xe0a0ff, 6, 3);
        break;
      case 'CLONE':
        fx.sprite({ tex: 'light_01', color: 0x7bffb0, pos: c, life: 0.3, size: r * 2.5, size1: r });
        fx.decal('circle_01', 0x7bffb0, floor, 0, 0, 0.6, r * 2.2, 0.4);
        radial(10, (a) => fx.sprite({ tex: 'star_01', color: 0xbfffd8, pos: c, vel: { x: Math.cos(a) * r * 2, y: rnd(1, 3), z: Math.sin(a) * r * 2 }, life: 0.45, size: 0.5, size1: 0.1, spin: 4 }));
        if (near) shake(0.15);
        break;
      case 'BLINK':
        fx.decal('circle_01', 0x9b7bff, floor, 0, 0, 0.5, r * 2.4, 0.4);
        fx.decal('circle_01', 0xd0c0ff, floor, 0, 0, 0.3, r * 1.6, 0.3);
        fx.sprite({ tex: 'magic_01', color: 0x9b7bff, pos: c, life: 0.4, size: r * 1.5, size1: 0.3, spin: -5 });
        fx.sparks(c, 0xc0a8ff, 8, 5);
        if (near) shake(0.1);
        break;
      default:
        fx.decal('circle_01', 0xffffff, floor, 0, 0, 0.6, r * 2.2, 0.4);
        break;
    }
  }

  /** Level 5: the skill's name over the caster's head, in the element's colour. */
  private ultName(e: ElementEffect): void {
    const el = elementFromCode(e.y1);
    if (!el) return;
    const info = CASTLE_ELEMENTS[el];
    const text = info.ult.toLocaleUpperCase('vi');
    const W = 1024;
    const H = 192;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d')!;
    let px = 96;
    g.font = `900 ${px}px system-ui, sans-serif`;
    const fit = g.measureText(text).width;
    if (fit > W - 80) {
      px = Math.floor((px * (W - 80)) / fit);
      g.font = `900 ${px}px system-ui, sans-serif`;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    // Soft glow, dark outline, then the fill.
    g.shadowColor = info.color;
    g.shadowBlur = 28;
    g.lineWidth = 16;
    g.strokeStyle = '#140c1e';
    g.strokeText(text, W / 2, H / 2 + 4);
    g.shadowBlur = 0;
    g.fillStyle = info.color;
    g.fillText(text, W / 2, H / 2 + 4);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.strokeText(text, W / 2, H / 2 + 4);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 30;
    const sw = 5.2;
    const sh = (sw * H) / W;
    let last = new THREE.Vector3(e.x, e.y, e.z);
    this.fx.custom(sprite, 1.6, (_f, _dt, age) => {
      const p = this.actorPos(e.owner);
      if (p) last = p.clone();
      // Pop in (0 → 1.15 → 1), hold, then rise and fade.
      const s = age < 0.12 ? (age / 0.12) * 1.15 : age < 0.22 ? 1.15 - ((age - 0.12) / 0.1) * 0.15 : 1;
      const out = Math.max(0, (age - 1.15) / 0.45);
      sprite.scale.set(sw * Math.max(0.01, s), sh * Math.max(0.01, s), 1);
      sprite.position.set(last.x, last.y + 3.2 + out * 0.6, last.z);
      mat.opacity = 1 - out;
    }, () => {
      mat.dispose();
      tex.dispose();
    });
    const p = this.actorPos(e.owner) ?? last;
    this.fx.sprite({ tex: 'light_01', color: info.color, pos: { x: p.x, y: p.y + 3.2, z: p.z }, life: 0.35, size: 1, size1: 5, opacity: 0.7 });
  }
}

/** Bão Táp funnel height. */
const TEMPEST_H = 9;
/** Diagonal wind streaks (white on clear) for the tornado funnel; each funnel gets its own copy to scroll. */
function windTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 128);
  for (let k = 0; k < 14; k++) {
    const y = Math.random() * 128;
    const w = 1 + Math.random() * 3;
    const a = 0.35 + Math.random() * 0.65;
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(-8, y);
    g.lineTo(72, y - 26);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}
