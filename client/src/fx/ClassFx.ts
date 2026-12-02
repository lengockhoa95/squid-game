import * as THREE from 'three';
import { CROSS_SLASH, ELEMENT_IDS, LEGEND, SKY_FALL } from '@sp/shared';
import type { ElementEffect } from '@sp/shared/schema';
import { fxTexture, type Particles } from './Particles.ts';
import { WeaponFx, dotTexture } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';
import { createWeaponModel } from '../player/characters.ts';
import { kitPiece } from '../minigames/Castle/castleKit.ts';
import { GATE_COLOR } from './MysticFx.ts';

/** Element colours in ELEMENT_IDS order (EARTH, WATER, THUNDER, WIND, FIRE, SWAP, CLONE, BLINK, DARK). */
const ELEMENT_COLORS = [0xc9a27e, 0x3a9fff, 0xfff27a, 0x7bffb0, 0xff7a2f, 0xd27dff, 0x7bffb0, 0x9b7bff, 0x8a5aff];
/** Tornado tints (y1): 1 FIRE, 2 ICE, 3 THUNDER, 4 WATER, 5 WIND, 6 EARTH, 7 DARK. */
export const TORNADO_TINT = [0x7bffb0, 0xff7a2f, 0xbff4ff, 0xfff27a, 0x3a9fff, 0xdff8ff, 0xc9a27e, 0x8a5aff];

/** Effects a class creates as a persistent object (moved / animated every frame). */
const PERSISTENT = new Set(['VOLT_ORB', 'HOLY', 'ICE_FIELD', 'KET_GIOI', 'MARK', 'ICE_ORB', 'FIRE_ORB', 'ANVIL', 'BALLISTA']);
/** One-shot class flashes (particles only). */
const ONE_SHOT = new Set(['NAPE', 'COLOSSUS_FALL', 'ESLASH', 'WIND_RING', 'SPEAR_DROP', 'ZAP', 'BLOOD_BURST', 'SHATTER', 'POP', 'SHOCK', 'METEOR', 'DOOMSHOT', 'AWAKEN', 'ARROW_RAIN', 'OVERHEAT', 'LOOT', 'WEB_NET', 'SHIELD_UP', 'CROSS_SLASH', 'LIGHT_BEAM']);

/**
 * Visuals for the Thức Tỉnh class passives and R skills: flying element slashes, lightning arcs,
 * a holy ring, a meteor, artillery marks, ice / fire orbs, the battle forge (a real hammer model).
 */
export class ClassFx {
  private readonly fx: Particles;
  private readonly w: WeaponFx;
  private readonly res: Array<{ dispose(): void }> = [];
  private readonly rockGeo = new THREE.DodecahedronGeometry(1.1, 0);
  private readonly rockMat = new THREE.MeshLambertMaterial({ color: 0x5a3a2a, emissive: 0xff4a10, emissiveIntensity: 0.6, flatShading: true });
  private readonly ringGeo = new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2);
  private readonly discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  private readonly chipGeo = new THREE.TetrahedronGeometry(0.1, 0);
  private readonly runeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly runeMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, alphaMap: fxTexture('magic_01'), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  private readonly shardGeo = new THREE.OctahedronGeometry(0.15, 0);
  private readonly crystalGeo = new THREE.ConeGeometry(1, 1.6, 5);
  private readonly cubeGeo = new THREE.BoxGeometry(2, 2, 2);
  private readonly cubeEdges = new THREE.EdgesGeometry(this.cubeGeo);

  constructor(fx: Particles, weapons: WeaponFx) {
    this.fx = fx;
    this.w = weapons;
    this.res.push(this.rockGeo, this.rockMat, this.ringGeo, this.discGeo, this.chipGeo, this.shardGeo, this.crystalGeo, this.cubeGeo, this.cubeEdges, this.runeGeo, this.runeMat);
  }

  dispose(): void {
    for (const r of this.res) r.dispose();
  }

  handles(kind: string): boolean {
    return PERSISTENT.has(kind) || ONE_SHOT.has(kind);
  }

  // --- persistent ------------------------------------------------------------------------------

  create(e: ElementEffect): THREE.Object3D | null {
    if (!PERSISTENT.has(e.kind)) return ONE_SHOT.has(e.kind) ? new THREE.Group() : null;
    const g = new THREE.Group();
    const r = e.y2 || 1;
    const basic = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    switch (e.kind) {
      case 'KET_GIOI': {
        // Kết Giới: a see-through cube of light with bright edges (size from y2).
        const faces = new THREE.Mesh(this.cubeGeo, basic(0xcfe4ff, 0.18));
        const edges = new THREE.LineSegments(this.cubeEdges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
        faces.name = 'faces';
        edges.name = 'edges';
        g.add(faces, edges);
        g.scale.setScalar(r);
        break;
      }
      case 'BALLISTA': {
        // Tháp Pháo: the Kenney castle-kit ballista.
        const model = kitPiece('siege-ballista', 1.3);
        if (model) {
          model.name = 'ballista';
          g.add(model);
        }
        this.fx.sprite({ tex: 'magic_01', color: 0xffd23f, pos: { x: e.x, y: e.y + 0.5, z: e.z }, life: 0.5, size: 3, size1: 0.5, spin: 3 });
        break;
      }
      case 'VOLT_ORB':
      case 'ICE_ORB':
      case 'FIRE_ORB': {
        const color = e.kind === 'VOLT_ORB' ? 0xfff27a : e.kind === 'ICE_ORB' ? 0x9ff0ff : 0xff7a2f;
        const size = e.kind === 'VOLT_ORB' ? 2.2 : 1.3;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color, transparent: true, depthWrite: false }));
        halo.scale.setScalar(size);
        const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0xffffff, transparent: true, depthWrite: false }));
        core.scale.setScalar(size * 0.45);
        g.add(halo, core);
        break;
      }
      case 'HOLY':
      case 'ICE_FIELD':
      case 'MARK':
      case 'ANVIL': {
        const color = e.kind === 'ICE_FIELD' ? 0x9fe8ff : e.kind === 'HOLY' ? 0xffe9a0 : e.kind === 'MARK' ? 0xff3b2f : 0xff9a3f;
        const ring = new THREE.Mesh(this.ringGeo, basic(color, 0.85));
        const disc = new THREE.Mesh(this.discGeo, basic(color, e.kind === 'MARK' ? 0.12 : 0.18));
        ring.scale.set(r, 1, r);
        disc.scale.set(r, 1, r);
        ring.position.y = disc.position.y = 0.06;
        g.add(ring, disc);
        if (e.kind === 'ICE_FIELD') {
          // Vùng Băng Giá: ice crystals jutting from the frozen patch.
          const mat = basic(0xdff8ff, 0.8);
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2 + Math.random();
            const d = r * (0.3 + Math.random() * 0.6);
            const c = new THREE.Mesh(this.crystalGeo, mat);
            c.position.set(Math.cos(a) * d, 0.2, Math.sin(a) * d);
            c.scale.set(0.25, 0.5 + Math.random() * 0.6, 0.25);
            c.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * 3, (Math.random() - 0.5) * 0.6);
            g.add(c);
          }
        }
        if (e.kind === 'HOLY') {
          // A slowly turning rune circle.
          const rune = new THREE.Mesh(this.runeGeo, this.runeMat);
          rune.scale.set(r * 1.9, 1, r * 1.9);
          rune.position.y = 0.08;
          rune.name = 'rune';
          g.add(rune);
        }
        if (e.kind === 'MARK') {
          // Crosshair lines.
          for (const a of [0, Math.PI / 2]) {
            const bar = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, 0.15).rotateX(-Math.PI / 2).rotateY(a), basic(color, 0.7));
            bar.position.y = 0.07;
            g.add(bar);
          }
        }
        if (e.kind === 'ANVIL') {
          // The forge hammer floats above the fire and strikes.
          const hammer = createWeaponModel('../weapons/survival/tool-hammer-upgraded');
          if (hammer) {
            hammer.scale.setScalar(2.4);
            hammer.name = 'hammer';
            g.add(hammer);
          }
        }
        break;
      }
    }
    return g;
  }

  /** Per frame for persistent effects; returns true when handled. */
  animate(o: THREE.Object3D, e: ElementEffect, age: number, f: number, dt: number): boolean {
    if (!PERSISTENT.has(e.kind)) return ONE_SHOT.has(e.kind);
    const fade = f > 0.9 ? (1 - f) / 0.1 : Math.min(1, age * 4);
    o.position.set(e.x, e.y, e.z);
    switch (e.kind) {
      case 'BALLISTA': {
        // Turns smoothly toward its target (the server sets yaw when it shoots).
        const want = e.yaw + Math.PI / 2;
        const d = Math.atan2(Math.sin(want - o.rotation.y), Math.cos(want - o.rotation.y));
        o.rotation.y += d * Math.min(1, dt * 10);
        if (f > 0.9) o.scale.setScalar(Math.max(0.01, fade));
        break;
      }
      case 'VOLT_ORB': {
        o.position.y = 1.4 + Math.sin(age * 5) * 0.15;
        o.scale.setScalar((1 + Math.sin(age * 22) * 0.08) * fade);
        if (Math.random() < dt * 30) {
          const a = Math.random() * Math.PI * 2;
          this.fx.sprite({ tex: 'spark_01', color: 0xfff27a, pos: { x: e.x + Math.cos(a) * 0.7, y: o.position.y + (Math.random() - 0.5), z: e.z + Math.sin(a) * 0.7 }, life: 0.2, size: 0.4, size1: 0.05 });
        }
        break;
      }
      case 'ICE_ORB':
      case 'FIRE_ORB': {
        o.scale.setScalar(fade);
        const fire = e.kind === 'FIRE_ORB';
        if (Math.random() < dt * 40) {
          this.fx.sprite({
            tex: fire ? 'flame_01' : 'star_01', color: fire ? 0xff7a2f : 0xbff4ff, pos: { x: e.x, y: e.y, z: e.z },
            vel: { x: 0, y: fire ? 1.2 : -0.3, z: 0 }, life: 0.35, size: 0.7, size1: 0.1, spin: 3,
          });
        }
        break;
      }
      case 'KET_GIOI': {
        // Drops from above onto them, turns slowly, a soft pulse; fades at the end.
        const r = e.y2 || 3;
        const drop = Math.max(0, 1 - age * 5);
        o.position.y = r + drop * 6;
        o.rotation.y += dt * 0.4;
        const faces = o.getObjectByName('faces') as THREE.Mesh | undefined;
        const edges = o.getObjectByName('edges') as THREE.LineSegments | undefined;
        if (faces) (faces.material as THREE.MeshBasicMaterial).opacity = (0.16 + Math.sin(age * 5) * 0.05) * fade;
        if (edges) (edges.material as THREE.LineBasicMaterial).opacity = 0.9 * fade;
        if (age < 0.25 && drop <= 0 && !o.userData.landed) {
          o.userData.landed = true;
          this.fx.decal('circle_01', 0xcfe4ff, { x: e.x, y: 0.1, z: e.z }, 0, 0, r, r * 3, 0.5, true, 0.8);
          this.fx.sparks({ x: e.x, y: 0.5, z: e.z }, 0xffffff, 10, 5);
        }
        break;
      }
      case 'ICE_FIELD': {
        o.position.y = 0;
        const [ring, disc] = o.children as THREE.Mesh[];
        (ring!.material as THREE.MeshBasicMaterial).opacity = 0.7 * fade;
        (disc!.material as THREE.MeshBasicMaterial).opacity = 0.3 * fade;
        o.scale.setScalar(Math.min(1, age * 6));
        if (Math.random() < dt * 16) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * (e.y2 || 2.6);
          this.fx.sprite({ tex: 'star_01', color: 0xdff8ff, pos: { x: e.x + Math.cos(a) * r, y: 0.2, z: e.z + Math.sin(a) * r }, vel: { x: 0, y: 0.8, z: 0 }, life: 0.6, size: 0.35, size1: 0.05 });
        }
        break;
      }
      case 'HOLY': {
        o.position.y = 0;
        const [ring, disc] = o.children as THREE.Mesh[];
        (ring!.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
        (disc!.material as THREE.MeshBasicMaterial).opacity = (0.18 + Math.sin(age * 4) * 0.06) * fade;
        const rune = o.getObjectByName('rune');
        if (rune) rune.rotation.y = age * 0.6;
        if (Math.random() < dt * 24) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * (e.y2 || 8);
          this.fx.sprite({ tex: 'light_01', color: 0xffe9a0, pos: { x: e.x + Math.cos(a) * r, y: 0.3, z: e.z + Math.sin(a) * r }, vel: { x: 0, y: 2.2, z: 0 }, life: 0.9, size: 0.5, size1: 0.1, additive: false, opacity: 0.85 });
        }
        break;
      }
      case 'MARK': {
        o.position.y = e.y;
        o.rotation.y += dt * 1.5;
        const pulse = 0.6 + Math.sin(age * 14) * 0.3;
        (o.children[0] as THREE.Mesh).material instanceof THREE.MeshBasicMaterial && (((o.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = pulse * fade);
        break;
      }
      case 'ANVIL': {
        o.position.y = 0;
        const hammer = o.getObjectByName('hammer');
        if (hammer) {
          // Lift, then slam every 0.6 s.
          const ph = (age % 0.6) / 0.6;
          const up = ph < 0.75 ? ph / 0.75 : 1 - (ph - 0.75) / 0.25;
          hammer.position.set(0, 1 + up * 1.6, 0);
          hammer.rotation.set(0, age * 0.5, -0.6 - up * 0.9);
          if (ph > 0.97 || ph < 0.03) {
            if (Math.random() < 0.5) this.fx.sparks({ x: e.x, y: 1, z: e.z }, 0xffc23f, 8, 5);
          }
        }
        if (Math.random() < dt * 20) {
          this.fx.sprite({ tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: 0xff7a2f, pos: { x: e.x + (Math.random() - 0.5) * 0.8, y: 0.3, z: e.z + (Math.random() - 0.5) * 0.8 }, vel: { x: 0, y: 2, z: 0 }, life: 0.5, size: 0.9, size1: 0.2, spin: 3 });
        }
        break;
      }
    }
    return true;
  }

  // --- one-shots -------------------------------------------------------------------------------

  burst(e: ElementEffect, localId: string): void {
    const fx = this.fx;
    const local = e.owner === localId;
    switch (e.kind) {
      case 'ESLASH': {
        // A crescent of the element flying out (Kiếm Sĩ Nguyên Tố).
        const idx = Math.round(e.y1);
        const color = new THREE.Color(idx >= 0 ? ELEMENT_COLORS[idx] ?? 0xbfe8ff : 0xbfe8ff);
        const size = e.y2 || 1;
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const dist = Math.hypot(e.x2 - e.x, e.z2 - e.z);
        const life = dist / 22;
        const g = this.w.crescent({ x: e.x, y: e.y + 0.9, z: e.z }, yaw, 1.1 * size, 0.6 * size, 1.1, 0, color, 0.04, life, false);
        const sx = e.x;
        const sz = e.z;
        const dummy = new THREE.Object3D();
        fx.custom(dummy, life, (ff) => {
          g.position.x = sx + (e.x2 - sx) * ff - Math.sin(yaw) * 1.1 * size;
          g.position.z = sz + (e.z2 - sz) * ff - Math.cos(yaw) * 1.1 * size;
          if (Math.random() < 0.6) {
            fx.sprite({ tex: idx === 4 ? 'flame_01' : 'spark_01', color: color.getHex(), pos: { x: sx + (e.x2 - sx) * ff, y: e.y + 0.9, z: sz + (e.z2 - sz) * ff }, life: 0.3, size: 0.5 * size, size1: 0.1, vel: { x: 0, y: 0.8, z: 0 } });
          }
        });
        break;
      }
      case 'CROSS_SLASH': {
        // Thập Tự Trảm: two great white blades cross in an X over the spot (the second a beat later)
        // and hang there for CROSS_SLASH.hold s, sparks crackling along them, a glow on the ground.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        const half = e.y2 || CROSS_SLASH.half;
        const y = (e.y1 || 1) + 0.2;
        const hold = CROSS_SLASH.hold;
        fx.decal('magic_01', 0xdfe8f0, { x: e.x, y: 0.08, z: e.z }, yaw + Math.PI / 4, 0, half * 1.2, half * 1.6, hold, true, 0.5);
        let spark = 0;
        fx.custom(new THREE.Object3D(), hold, (_f, dt) => {
          spark -= dt;
          if (spark > 0) return;
          spark = 0.08;
          const a = yaw + (Math.random() < 0.5 ? Math.PI / 4 : -Math.PI / 4);
          const d = (Math.random() * 2 - 1) * half;
          fx.sparks({ x: e.x + Math.sin(a) * d, y, z: e.z + Math.cos(a) * d }, 0xffffff, 2, 3);
        });
        [yaw + Math.PI / 4, yaw - Math.PI / 4].forEach((a, k) => {
          const dx = Math.sin(a) * half;
          const dz = Math.cos(a) * half;
          const draw = () => {
            const from = new THREE.Vector3(e.x - dx, y, e.z - dz);
            const to = new THREE.Vector3(e.x + dx, y, e.z + dz);
            this.w.ribbon(from, to, 0xdfe8f0, 1.6, hold, 0.15, 'beam');
            this.w.ribbon(from, to, 0xffffff, 0.5, hold * 0.9, 0.15, 'beam');
            fx.sparks({ x: e.x, y, z: e.z }, 0xffffff, 8, 6);
          };
          if (k === 0) draw();
          else setTimeout(draw, 120);
        });
        fx.sprite({ tex: 'light_01', color: 0xffffff, pos: { x: e.x, y, z: e.z }, life: 0.35, size: 2, size1: 6, opacity: 0.8 });
        if (local) shake(0.18);
        break;
      }
      case 'LIGHT_BEAM': {
        // Bát Môn: every punch throws a small fist of khí down its line of light, in the gates' colour.
        const gate = Math.round(e.y2);
        const color = GATE_COLOR[Math.max(1, Math.min(8, gate))]!;
        const from = new THREE.Vector3(e.x, e.y1 || 1, e.z);
        const to = new THREE.Vector3(e.x2, e.y1 || 1, e.z2);
        this.w.ribbon(from, to, color, 0.5 + gate * 0.05, 0.22, 0.1, 'beam');
        this.w.ribbon(from, to, 0xffffff, 0.16, 0.18, 0.1, 'beam');
        this.w.fist.fly(from, to, color, 0.75 + gate * 0.06, 0.2, 1, 1);
        break;
      }
      case 'LOOT': {
        // Đồ boss received: a golden column of light and sparkles.
        const base = { x: e.x, y: (e.y1 || 0) + 0.2, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xffd23f, pos: { x: e.x, y: base.y + 1, z: e.z }, life: 0.7, size: 1.5, size1: 4, opacity: 0.8 });
        for (let k = 0; k < 14; k++) {
          fx.sprite({ tex: 'star_01', color: k % 2 ? 0xffe9a0 : 0xffffff, pos: { x: e.x + (Math.random() - 0.5) * 1.2, y: base.y, z: e.z + (Math.random() - 0.5) * 1.2 }, vel: { x: 0, y: 3 + Math.random() * 3, z: 0 }, life: 0.9, size: 0.4, size1: 0.1 });
        }
        fx.decal('circle_01', 0xffd23f, base, 0, 0, 0.5, 3, 0.6, true, 0.8);
        break;
      }
      case 'WEB_NET': {
        // Cung Tơ Nhện / Áo Choàng Tơ: a white web thrown over the spot.
        const r = e.y2 || 2;
        fx.decal('circle_01', 0xf0f4ff, { x: e.x, y: 0.1, z: e.z }, 0, 0, r * 0.6, r * 2.2, 0.9, false, 0.85);
        fx.decal('twirl_01', 0xffffff, { x: e.x, y: 0.12, z: e.z }, Math.random() * 6, 0, r * 2, r * 2, 1.6, false, 0.7);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          this.w.ribbon(new THREE.Vector3(e.x, 0.15, e.z), new THREE.Vector3(e.x + Math.cos(a) * r, 0.15, e.z + Math.sin(a) * r), 0xffffff, 0.06, 1.2, 0.1, 'beam');
        }
        break;
      }
      case 'SHIELD_UP': {
        // Khiên Hắc Ám: a violet bubble wraps the player.
        const c = { x: e.x, y: (e.y || 0) + 1, z: e.z };
        fx.sprite({ tex: 'circle_01', color: 0xb07dff, pos: c, life: 0.5, size: 0.8, size1: 2.6, opacity: 0.8 });
        fx.sprite({ tex: 'magic_01', color: 0x8a5aff, pos: c, life: 0.6, size: 2.4, size1: 1.2, spin: 3 });
        break;
      }
      case 'ARROW_RAIN': {
        // Mưa Tên: a volley falls from the sky over the target circle.
        const r = e.y2 || 4;
        const gy = e.y1 || 0;
        fx.decal('circle_01', 0xffe0a0, { x: e.x, y: gy + 0.08, z: e.z }, 0, 0, r * 2.2, r * 2.2, LEGEND.rainDelay, false, 0.5);
        for (let k = 0; k < 18; k++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * r;
          const to = new THREE.Vector3(e.x + Math.cos(a) * d, gy + 0.1, e.z + Math.sin(a) * d);
          const from = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 14, (Math.random() - 0.5) * 2));
          // Arrows come down slowly (≈1.3 s in the air) and all land as the circle closes.
          setTimeout(() => this.w.tracer(from, to, 0xffe0b0, 11, 1.2, 0.08, () => fx.sparks(to, 0xfff0d0, 3, 2)), Math.max(0, LEGEND.rainDelay - 1.45) * 1000 + Math.random() * 250);
        }
        break;
      }
      case 'OVERHEAT': {
        // Quá Nhiệt: the barrel glows red, sparks and heat shimmer.
        const p = { x: e.x, y: e.y1 || 1.4, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xff4a1f, pos: p, life: 0.5, size: 1, size1: 3, opacity: 0.8 });
        fx.sparks(p, 0xff8a2f, 14, 5);
        for (let k = 0; k < 6; k++) fx.sprite({ tex: 'flame_01', color: 0xff6a2f, pos: p, vel: { x: (Math.random() - 0.5) * 2, y: 2 + Math.random(), z: (Math.random() - 0.5) * 2 }, life: 0.5, size: 0.6, size1: 0.1, spin: 3 });
        break;
      }
      case 'WIND_RING': {
        const r = e.y2 || 3.6;
        fx.decal('circle_01', 0xbfffe0, { x: e.x, y: (e.y1 || 0) + 0.3, z: e.z }, 0, 0, 0.5, r * 2.2, 0.3, false, 0.8);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          fx.sprite({ tex: 'twirl_01', color: 0x7bffb0, pos: { x: e.x + Math.cos(a) * r * 0.7, y: (e.y1 || 0) + 0.8, z: e.z + Math.sin(a) * r * 0.7 }, vel: { x: -Math.sin(a) * 6, y: 0.5, z: Math.cos(a) * 6 }, life: 0.35, size: 1, size1: 0.3, spin: 10, additive: false, opacity: 0.85 });
        }
        break;
      }
      case 'SPEAR_DROP': {
        const top = new THREE.Vector3(e.x, 16, e.z);
        const ground = new THREE.Vector3(e.x, 0.1, e.z);
        fx.decal('circle_01', 0xff7bd5, { x: e.x, y: 0.08, z: e.z }, 0, 0, 5, 5, 0.45, false, 0.5);
        const dummy = new THREE.Object3D();
        let hit = false;
        fx.custom(dummy, 0.5, (ff) => {
          if (ff < 0.9 || hit) return;
          hit = true;
          this.w.ribbon(top, ground, 0xff7bd5, 1.4, 0.5, 1, 'spike');
          this.w.ribbon(top, ground, 0xffffff, 0.5, 0.35, 1, 'spike');
          fx.decal('circle_01', 0xff9be0, { x: e.x, y: 0.1, z: e.z }, 0, 0, 1, 11, 0.5);
          this.w.groundHit({ x: e.x, y: 0.05, z: e.z }, 2.2);
          fx.sprite({ tex: 'light_01', color: 0xff7bd5, pos: { x: e.x, y: 1, z: e.z }, life: 0.4, size: 6, size1: 1.5 });
          shake(local ? 0.35 : 0.12);
        });
        break;
      }
      case 'ZAP': {
        // A jagged arc of lightning between two points.
        const a = new THREE.Vector3(e.x, e.y1 || 1, e.z);
        const b = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        const segs = 5;
        let prev = a.clone();
        for (let k = 1; k <= segs; k++) {
          const next = a.clone().lerp(b, k / segs);
          if (k < segs) next.add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8));
          this.w.ribbon(prev, next, 0xfff27a, 0.28, 0.16, 1, 'beam');
          prev = next;
        }
        fx.sparks(b, 0xfff27a, 4, 3);
        break;
      }
      case 'BLOOD_BURST': {
        const r = e.y2 || 2;
        const c = { x: e.x, y: 1, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xff2a4a, pos: c, life: 0.35, size: r * 1.5, size1: r * 0.5 });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          fx.sprite({ tex: 'smoke_01', color: 0xb0102a, pos: c, vel: { x: Math.cos(a) * r * 2, y: 1 + Math.random() * 2, z: Math.sin(a) * r * 2 }, life: 0.6, size: 0.8, size1: 1.8, additive: false, opacity: 0.8, spin: 2 });
        }
        fx.decal('circle_01', 0xff2a4a, { x: e.x, y: 0.08, z: e.z }, 0, 0, 0.5, r * 2.2, 0.45, false, 0.8);
        this.w.debris(c, this.chipGeo, this.w.chipMat(0xc0102a), 8, 5, 0.7);
        if (r > 3) shake(local ? 0.3 : 0.1);
        break;
      }
      case 'SHATTER': {
        const c = { x: e.x, y: 0.8, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xffffff, pos: c, life: 0.2, size: 3, size1: 0.5 });
        fx.sparks(c, 0x9ff0ff, 10, 5);
        this.w.debris(c, this.shardGeo, this.w.chipMat(0xbff4ff), 8, 5, 0.8);
        break;
      }
      case 'POP': {
        const r = e.y2 || 1.5;
        const c = { x: e.x, y: 0.6, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xffc23f, pos: c, life: 0.2, size: r * 2, size1: r * 0.6 });
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          fx.sprite({ tex: 'flame_01', color: 0xff7a2f, pos: c, vel: { x: Math.cos(a) * r * 2.5, y: 1.5, z: Math.sin(a) * r * 2.5 }, life: 0.3, size: 0.5 * r, size1: 1.1 * r, spin: 3 });
        }
        fx.smoke(c, 0.7 * r, 2);
        if (r >= 2.5) fx.decal('scorch_01', 0x2a1a10, { x: e.x, y: 0.05, z: e.z }, Math.random() * 6, 0, r, r * 1.2, 1.5, false, 0.6);
        break;
      }
      case 'SHOCK': {
        // Sốc Nhiệt: ice meets fire.
        const c = { x: e.x, y: 1, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xff9adf, pos: c, life: 0.3, size: 3.5, size1: 0.8 });
        fx.sparks(c, 0x9ff0ff, 6, 5);
        fx.sparks(c, 0xff7a2f, 6, 5);
        fx.decal('circle_01', 0xff9adf, { x: e.x, y: 0.1, z: e.z }, 0, 0, 0.5, 3.5, 0.35);
        break;
      }
      case 'METEOR': {
        const to = new THREE.Vector3(e.x2, 0.6, e.z2);
        const from = new THREE.Vector3(e.x2 - 8, 26, e.z2 - 8);
        const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
        fx.decal('circle_01', 0xff4a1a, { x: e.x2, y: 0.08, z: e.z2 }, 0, 0, e.y2 || 7, (e.y2 || 7) * 0.4, SKY_FALL, false, 0.6);
        fx.lob(rock, from, to, SKY_FALL, 0);
        const dummy = new THREE.Object3D();
        fx.custom(dummy, SKY_FALL, (ff) => {
          const p = from.clone().lerp(to, ff);
          fx.sprite({ tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f, pos: p, life: 0.4, size: 2.2, size1: 0.6, spin: 4 });
        });
        break;
      }
      case 'DOOMSHOT': {
        const a = new THREE.Vector3(e.x, e.y1, e.z);
        const b = new THREE.Vector3(e.x2, e.y2, e.z2);
        this.w.ribbon(a, b, 0xffd23f, 1.6, 0.7, 1, 'beam');
        this.w.ribbon(a, b, 0xffffff, 0.45, 0.5, 1, 'beam');
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        for (let k = 1; k <= 3; k++) fx.decal('circle_01', 0xffd23f, a.clone().lerp(b, k * 0.04), yaw, Math.PI / 2, 0.4, 2 + k, 0.35);
        fx.sprite({ tex: 'light_01', color: 0xffd23f, pos: a, life: 0.3, size: 3, size1: 0.6 });
        shake(local ? 0.4 : 0.1);
        break;
      }
      case 'NAPE': {
        // Đánh trúng gáy: a golden burst at the crystal.
        const c = { x: e.x, y: e.y1, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xffe14a, pos: c, life: 0.3, size: 5, size1: 1 });
        fx.sprite({ tex: 'star_01', color: 0xffffff, pos: c, life: 0.25, size: 3, size1: 0.5, spin: 6 });
        fx.sparks(c, 0xffd23f, 14, 7);
        this.w.debris(c, this.shardGeo, this.w.chipMat(0xffe14a), 6, 5, 0.8);
        shake(local ? 0.25 : 0.06);
        break;
      }
      case 'COLOSSUS_FALL': {
        // Timber: a line of dust and rubble where it lands.
        const len = Math.hypot(e.x2 - e.x, e.z2 - e.z);
        const dir = { x: (e.x2 - e.x) / (len || 1), z: (e.z2 - e.z) / (len || 1) };
        const dummy = new THREE.Object3D();
        let done = false;
        fx.custom(dummy, 1.6, (ff) => {
          if (ff < 0.55 || done) return;
          done = true;
          shake(0.6);
          for (let k = 0; k <= 8; k++) {
            const p = { x: e.x + dir.x * len * (k / 8), y: 0.3, z: e.z + dir.z * len * (k / 8) };
            fx.smoke(p, 2.2, 3);
            if (k % 2 === 0) this.w.groundHit({ x: p.x, y: 0.05, z: p.z }, 1.4);
          }
        });
        break;
      }
      case 'AWAKEN': {
        // Thức Tỉnh: a column of light and a golden ring.
        const c = { x: e.x, y: 0.1, z: e.z };
        fx.decal('magic_01', 0xffd23f, c, 0, 0, 1, 6, 1.2);
        this.w.ribbon(new THREE.Vector3(e.x, 0, e.z), new THREE.Vector3(e.x, 12, e.z), 0xffe680, 2.2, 1.2, 1, 'beam');
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          fx.sprite({ tex: 'star_01', color: 0xffd23f, pos: { x: e.x + Math.cos(a), y: 0.5, z: e.z + Math.sin(a) }, vel: { x: Math.cos(a) * 2, y: 4 + Math.random() * 2, z: Math.sin(a) * 2 }, life: 1, size: 0.6, size1: 0.1, spin: 4 });
        }
        if (local) shake(0.25);
        break;
      }
    }
  }
}

/** Index of an element id for ESLASH colours (−1 = none). */
export function elementIndex(id: string): number {
  return ELEMENT_IDS.indexOf(id as (typeof ELEMENT_IDS)[number]);
}
