import * as THREE from 'three';
import { ELEMENT_FX, ENGINE, FX_ULT, elementFromCode, LORDS, SLOT_LOOKS, WEAPONS, createElementField, mimicWeapon, type ElementField } from '@sp/shared';
import type { ElementEffect, MatchState } from '@sp/shared/schema';
import type { MaterialLibrary } from '../core/MaterialLibrary.ts';
import { ResourceTracker } from '../core/ResourceTracker.ts';
import type { CharacterBody } from '../player/CharacterBody.ts';
import { createCharacterBody } from '../player/characters.ts';
import { NameTag } from '../player/NameTag.ts';
import { audio } from '../audio/AudioManager.ts';
import { Particles, fxTexture } from '../fx/Particles.ts';
import { WeaponFx } from '../fx/WeaponFx.ts';
import { MountFx } from '../fx/MountFx.ts';
import { StormFx } from '../fx/StormFx.ts';
import { TaijiMillFx } from '../fx/TaijiMillFx.ts';
import { MonsterFx } from '../fx/MonsterFx.ts';
import { MysticFx } from '../fx/MysticFx.ts';
import { MoveFx } from '../fx/MoveFx.ts';
import { HonBinhFx } from '../fx/HonBinhFx.ts';
import { ClassFx, TORNADO_TINT } from '../fx/ClassFx.ts';
import { ElementSkillFx } from '../fx/ElementSkillFx.ts';
import { UltFx } from '../fx/UltFx.ts';
import { shake } from '../core/CameraManager.ts';

interface Drawn {
  object: THREE.Object3D;
  kind: string;
  clone?: { model: CharacterBody; tag: NameTag | null };
}

interface StatusMarks {
  stun: THREE.Mesh;
  fire: THREE.Mesh;
}

/**
 * Draws element effects from the synced list (pillars, puddles, clones, flashes) and status marks
 * above players (stun halo, fire trail). Also mirrors pillars/puddles into an ElementField so the
 * local prediction steps through the same obstacles as the server.
 */

/** Găng Nguyên Tố orb colours by element ('' = arcane violet). */
const ORB_COLOR: Record<string, number> = {
  EARTH: 0xc9a27e, WATER: 0x3a9fff, THUNDER: 0xfff27a, WIND: 0x7bffb0, FIRE: 0xff7a2f, SWAP: 0xd27dff, CLONE: 0x7bffb0, BLINK: 0x9b7bff, DARK: 0x8a5aff,
};
/** Xạ Thủ Sao Chép shots per copied weapon: colour, streak length / width, head glow, pellets. */
const MIMIC_SHOT_LOOK: Partial<Record<string, { color: number; length: number; width: number; glow: number; count: number }>> = {
  BOW: { color: 0xfff0c0, length: 1.6, width: 0.12, glow: 0.5, count: 1 },
  GUN: { color: 0xffb040, length: 2, width: 0.14, glow: 0.7, count: 1 },
  SHOTGUN: { color: 0xffa030, length: 1.2, width: 0.12, glow: 0.5, count: 4 },
  CROSSBOW: { color: 0xffffff, length: 3.2, width: 0.16, glow: 0.8, count: 1 },
  LASER: { color: 0x6ff7ff, length: 4, width: 0.22, glow: 1, count: 1 },
  STAFF: { color: 0xff7a2f, length: 1, width: 0.35, glow: 1.6, count: 1 },
};

/** Effects whose drawn object owns its materials (disposed when the effect ends). */
const OWN_MATERIALS = new Set(['ESPHERE', 'KET_GIOI', 'HOLY', 'ICE_FIELD', 'MARK']);

export class ElementEffectsView {
  readonly root = new THREE.Group();
  readonly field: ElementField = createElementField();
  private readonly materials: MaterialLibrary;
  private readonly res = new ResourceTracker();
  private readonly drawn = new Map<number, Drawn>();
  private readonly marks = new Map<string, StatusMarks>();
  private readonly seen = new Set<number>();
  private readonly live = new Set<number>();
  private readonly geo: Record<'pillar' | 'disc' | 'bolt' | 'ring' | 'cone' | 'torus', THREE.BufferGeometry>;
  private readonly mat: Record<'pillar' | 'puddle' | 'bolt' | 'wind' | 'blink' | 'swap' | 'dark' | 'fire' | 'stun' | 'rescue', THREE.Material>;
  /** Called once for every effect that appears (e.g. play the attacker's swing animation). */
  onNewEffect: ((e: ElementEffect) => void) | null = null;
  private actorPos: ((id: string) => THREE.Vector3 | null) | null = null;
  private readonly ropeMat = new THREE.LineBasicMaterial({ color: 0xe8d9b8 });
  private readonly rockGeo = new THREE.DodecahedronGeometry(0.7, 0);
  private readonly stoneGeo = new THREE.DodecahedronGeometry(1, 0);
  /** Electric ground: a faint additive glow (the sparks do the rest). */
  private readonly fieldMat = new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  private readonly stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a7a68, flatShading: true });
  private readonly portalGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly portalMat = new THREE.MeshBasicMaterial({ map: fxTexture('magic_01'), color: 0xb07dff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  private readonly rockMat = new THREE.MeshLambertMaterial({ color: 0x7a7480 });
  /** Huyền Thủy bậc 4: the pool frozen to ice. */
  private readonly iceMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
  private readonly iceRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  /** Hắc Dạ: the giant cloud, darker. */
  private readonly nightMat = new THREE.MeshBasicMaterial({ color: 0x0a0614, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  /** Kenney particle textures for combat effects. */
  /** Pháp Tướng: how big a player's attacks are drawn (1 = normal; the scene sets it). */
  giant: (owner: string) => number = () => 1;
  readonly fx = new Particles();
  /** Slashes, bullets, arrows, shells (Thủ Thành weapons). */
  readonly weapons = new WeaponFx(this.fx);
  /** Thức Tỉnh class passives / skills. */
  private readonly classFx = new ClassFx(this.fx, this.weapons);
  /** Chiêu thú. */
  private readonly mountFx = new MountFx(this.fx, this.weapons);
  private readonly stormFx = new StormFx(this.fx);
  private readonly taijiFx = new TaijiMillFx(this.fx);
  /** Special monsters, mythic weapons. */
  private readonly monsterFx = new MonsterFx(this.fx, this.weapons);
  /** Phi Kiếm, Phiên Thiên Ấn, Phi Tiêu. */
  private readonly mysticFx = new MysticFx(this.fx, this.weapons);
  /** Nguyên tố Thủ Thành (phun lửa, núi lửa, Địa Long, Thủy Ngục, bão…). */
  private readonly skillFx = new ElementSkillFx(this.fx);
  /** Bậc 5 looks: storm bolts, Hắc Dạ hands, Càn Khôn seal and space rift, clones shattering, Thuấn Sát. */
  private readonly ultFx = new UltFx(this.fx, (x, z, r) => {
    const me = this.actorPos?.(this.localId);
    return !!me && Math.hypot(me.x - x, me.z - z) < r;
  });
  /** Chạy / nhảy theo vũ khí. */
  readonly moveFx = new MoveFx(this.fx, this.weapons);
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  /** Hồn Binh: boss ghosts. */
  private readonly honBinh: HonBinhFx;

  constructor(materials: MaterialLibrary) {
    this.materials = materials;
    this.honBinh = new HonBinhFx(this.fx);
    this.mountFx.materials = materials;
    this.root.add(this.fx.root);
    const t = <G extends THREE.BufferGeometry>(g: G) => this.res.track(g);
    this.geo = {
      pillar: t(new THREE.CylinderGeometry(ELEMENT_FX.pillarRadius, ELEMENT_FX.pillarRadius * 1.15, ELEMENT_FX.pillarHeight, 7)),
      disc: t(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2)),
      bolt: t(new THREE.CylinderGeometry(0.12, 0.3, 14, 5)),
      ring: t(new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2)),
      cone: t(new THREE.ConeGeometry(0.35, 0.9, 6)),
      torus: t(new THREE.TorusGeometry(0.4, 0.06, 4, 12).rotateX(Math.PI / 2)),
    };
    const basic = (color: number, opacity: number) =>
      this.res.track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    this.mat = {
      pillar: materials.lambert(0x8a5a32),
      puddle: basic(0x2f8fff, 0.55),
      bolt: basic(0xfff27a, 0.95),
      wind: basic(0xdff8ff, 0.8),
      blink: basic(0x9b7bff, 0.85),
      swap: basic(0xd27dff, 0.85),
      dark: basic(0x1a1030, 0.75),
      fire: basic(0xff7a2f, 0.85),
      stun: basic(0xffe14a, 0.95),
      rescue: basic(0xff4f6d, 0.9),
    };
  }

  /** Rebuild the prediction field from the latest state (call on every snapshot). */
  syncField(state: MatchState): void {
    this.field.pillars.length = 0;
    this.field.puddles.length = 0;
    state.effects.forEach((e) => {
      if (e.kind === 'PILLAR') this.field.pillars.push({ x: e.x, y: e.y, z: e.z, until: e.until });
      else if (e.kind === 'PUDDLE') this.field.puddles.push({ x: e.x, y: e.y, z: e.z, until: e.until, owner: e.owner });
    });
  }

  /** The local player's id (their own shots shake the screen). */
  localId = '';

  /** Bát Môn (Truyền thuyết+): the two floating fists beside a player (every frame; `on` false puts them away). */
  gateFists(id: string, pos: THREE.Vector3, yaw: number, on: boolean): void {
    this.mysticFx.gateFists(id, pos, yaw, on);
  }

  update(dt: number, state: MatchState, gameTime: number, actorPosition: (id: string) => THREE.Vector3 | null): void {
    this.actorPos = actorPosition;
    this.monsterFx.actorPos = actorPosition;
    this.mysticFx.actorPos = actorPosition;
    this.mysticFx.localId = this.localId;
    this.mountFx.localId = this.localId;
    this.taijiFx.actorPos = actorPosition;
    this.mysticFx.giant = this.giant;
    this.mysticFx.monsters = () => state.castle?.monsters ?? [];
    this.skillFx.actorPos = actorPosition;
    this.skillFx.localId = this.localId;
    const live = this.live;
    live.clear();
    state.effects.forEach((e) => {
      live.add(e.id);
      let d = this.drawn.get(e.id);
      if (!d) {
        d = this.create(e, state);
        this.drawn.set(e.id, d);
        this.root.add(d.object);
        if (!this.seen.has(e.id)) {
          this.seen.add(e.id);
          this.playCue(e.kind);
          this.spawnFx(e, state);
          this.onNewEffect?.(e);
        }
      }
      this.animate(d, e, dt, gameTime);
    });
    for (const [id, d] of this.drawn) {
      if (live.has(id)) continue;
      d.object.removeFromParent();
      if (d.kind === 'HOOK') ((d.object as THREE.Group).children[0] as THREE.Line).geometry.dispose();
      if (d.kind === 'SHADOW' && d.object.userData.ninja) {
        const p = d.object.position;
        this.fx.smoke({ x: p.x, y: p.y + 0.6, z: p.z }, 1.4, 5);
      }
      d.clone?.tag?.dispose();
      d.clone?.model.dispose();
      this.mountFx.release(d.object);
      this.skillFx.release(d.object, d.kind);
      if (OWN_MATERIALS.has(d.kind)) {
        // These make their own materials per effect (colours, fades): free them with it.
        d.object.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh || (o as THREE.LineSegments).isLineSegments) (mesh.material as THREE.Material).dispose();
        });
      }
      this.drawn.delete(id);
    }
    if (this.seen.size > 500) this.seen.clear();
    this.mysticFx.tick(dt);
    this.fx.update(dt);

    // Status marks follow the rendered characters.
    state.players.forEach((p) => {
      const stunned = gameTime < p.stunUntil;
      const hasted = gameTime < p.hasteUntil;
      let m = this.marks.get(p.id);
      if (!m && !stunned && !hasted) return;
      if (!m) {
        m = { stun: new THREE.Mesh(this.geo.torus, this.mat.stun), fire: new THREE.Mesh(this.geo.cone, this.mat.fire) };
        this.root.add(m.stun, m.fire);
        this.marks.set(p.id, m);
      }
      const pos = actorPosition(p.id);
      m.stun.visible = stunned && pos !== null;
      m.fire.visible = hasted && pos !== null;
      if (!pos) return;
      m.stun.position.set(pos.x, pos.y + 1.75, pos.z);
      m.stun.rotation.y += dt * 8;
      m.fire.position.set(pos.x, pos.y + 0.3, pos.z);
      // Lửa: flames and embers trail behind the runner.
      if (hasted && Math.random() < dt * 18) {
        this.fx.sprite({ tex: Math.random() < 0.6 ? 'flame_01' : 'spark_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f, pos: { x: pos.x + (Math.random() - 0.5) * 0.5, y: pos.y + 0.15, z: pos.z + (Math.random() - 0.5) * 0.5 }, vel: { x: 0, y: 1.2, z: 0 }, life: 0.45, size: 0.6, size1: 0.15 });
      }
      m.fire.rotation.x = Math.PI; // flame points down = trail under the feet
      m.fire.scale.setScalar(0.8 + Math.sin(gameTime * 30) * 0.2);
    });
  }

  dispose(): void {
    this.classFx.dispose();
    this.skillFx.dispose();
    this.ultFx.dispose();
    this.mountFx.dispose();
    this.monsterFx.dispose();
    this.mysticFx.dispose();
    this.shadowMat.dispose();
    this.ninjaMat.dispose();
    this.weapons.dispose();
    this.fx.dispose();
    this.ropeMat.dispose();
    this.rockGeo.dispose();
    this.stoneGeo.dispose();
    this.fieldMat.dispose();
    this.stoneMat.dispose();
    this.portalGeo.dispose();
    this.portalMat.dispose();
    this.rockMat.dispose();
    this.iceMat.dispose();
    this.iceRingMat.dispose();
    this.nightMat.dispose();
    for (const d of this.drawn.values()) {
      d.clone?.tag?.dispose();
      d.clone?.model.dispose();
    }
    this.drawn.clear();
    this.marks.clear();
    this.root.removeFromParent();
    this.root.clear();
    this.res.dispose();
  }

  private readonly shadowMat = new THREE.MeshBasicMaterial({ color: 0x6a4bd6, transparent: true, opacity: 0.55, depthWrite: false });
  /** Ảnh Phân Thân: shadow ninjas. */
  private readonly ninjaMat = new THREE.MeshBasicMaterial({ color: 0x0c0c14, transparent: true, opacity: 0.82, depthWrite: false });

  private create(e: ElementEffect, state: MatchState): Drawn {
    const cls = this.skillFx.create(e) ?? this.classFx.create(e) ?? this.mountFx.create(e) ?? this.stormFx.create(e) ?? this.monsterFx.create(e);
    if (cls) return { object: cls, kind: e.kind };
    switch (e.kind) {
      case 'PILLAR': {
        // A craggy stone column: three rough rocks stacked (centred like the old cylinder).
        const g = new THREE.Group();
        const H = ELEMENT_FX.pillarHeight;
        for (let k = 0; k < 3; k++) {
          const rock = new THREE.Mesh(this.stoneGeo, this.stoneMat);
          const r = ELEMENT_FX.pillarRadius * (1.15 - k * 0.18);
          rock.scale.set(r, H / 3 / 1.4, r);
          rock.position.set((Math.random() - 0.5) * 0.2, -H / 2 + (k + 0.5) * (H / 3), (Math.random() - 0.5) * 0.2);
          rock.rotation.y = Math.random() * 6;
          rock.castShadow = rock.receiveShadow = true;
          g.add(rock);
        }
        return { object: g, kind: e.kind };
      }
      case 'POOL':
      case 'FIELD':
      case 'CLOUD': {
        // Ground discs (water / electric / darkness) with rings that ripple outward.
        const mat = e.kind === 'POOL' ? this.mat.puddle : e.kind === 'FIELD' ? this.fieldMat : e.y1 >= 1 ? this.nightMat : this.mat.dark;
        const g = new THREE.Group();
        g.add(new THREE.Mesh(this.geo.disc, mat));
        for (let k = 0; k < 2; k++) g.add(new THREE.Mesh(this.geo.ring, e.kind === 'POOL' ? this.mat.wind : mat));
        return { object: g, kind: e.kind };
      }
      case 'PORTAL': {
        const g = new THREE.Group();
        const swirl = new THREE.Mesh(this.portalGeo, this.portalMat);
        g.add(swirl, new THREE.Mesh(this.geo.ring, this.mat.blink));
        return { object: g, kind: e.kind };
      }
      case 'VORTEX':
      case 'FIREPATCH':
      case 'WAVE':
      case 'PHOENIX':
      case 'NIGHT':
        return { object: new THREE.Group(), kind: e.kind }; // particles (animate)
      case 'PUDDLE':
        return { object: new THREE.Mesh(this.geo.disc, this.mat.puddle), kind: e.kind };
      case 'BOLT':
        return { object: new THREE.Group(), kind: e.kind }; // a jagged bolt of beams (spawnFx)
      case 'SHADOW':
      case 'CLONE': {
        const look = SLOT_LOOKS[e.slot] ?? SLOT_LOOKS[0]!;
        const owner = state.players.get(e.owner);
        const model = createCharacterBody(this.materials, e.slot, owner?.character ?? '');
        if (e.kind === 'SHADOW') {
          // Vạn Ảnh: a see-through violet copy (no name tag); Ảnh Phân Thân (y1 = 1): a black ninja shadow.
          const ninja = e.y1 === 1;
          model.group.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.material = ninja ? this.ninjaMat : this.shadowMat;
            mesh.castShadow = false;
          });
          model.group.userData.ninja = ninja;
          model.group.userData.owner = e.owner;
          if (ninja) {
            model.setNinja?.(true);
            this.fx.smoke({ x: e.x, y: e.y + 0.6, z: e.z }, 1.4, 5);
          }
          if (owner && owner.weapon in WEAPONS) model.setWeapon(WEAPONS[owner.weapon as keyof typeof WEAPONS].model, owner.weaponTier);
          this.fx.sprite({ tex: 'magic_01', color: 0x8a7bff, pos: { x: e.x, y: e.y + 0.9, z: e.z }, life: 0.5, size: 2.4, size1: 0.4, spin: 4 });
          return { object: model.group, kind: e.kind, clone: { model, tag: null } };
        }
        model.setElement('CLONE'); // same body, tattoo and name as the caster: clones are indistinguishable
        // …and the same weapon (they fight with it).
        if (owner && owner.weapon in WEAPONS) model.setWeapon(WEAPONS[owner.weapon as keyof typeof WEAPONS].model, owner.weaponTier);
        this.fx.sprite({ tex: 'magic_01', color: 0x7bffb0, pos: { x: e.x, y: e.y + 0.9, z: e.z }, life: 0.5, size: 2.4, size1: 0.4, spin: 4 });
        let tag: NameTag | null = null;
        if (owner) {
          tag = new NameTag(owner.nickname, look.color);
          tag.attach(model.group, model.tagHeight);
        }
        return { object: model.group, kind: e.kind, clone: { model, tag } };
      }
      case 'SWAP': {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(this.geo.ring, this.mat.swap), new THREE.Mesh(this.geo.ring, this.mat.swap));
        return { object: g, kind: e.kind };
      }
      case 'BLINK': {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(this.geo.ring, this.mat.blink), new THREE.Mesh(this.geo.ring, this.mat.blink));
        return { object: g, kind: e.kind };
      }
      case 'WIND':
      case 'BUMP':
        return { object: new THREE.Mesh(this.geo.ring, this.mat.wind), kind: e.kind };
      case 'DARK':
        return { object: new THREE.Mesh(this.geo.disc, this.mat.dark), kind: e.kind };
      case 'RESCUE':
        return { object: new THREE.Mesh(this.geo.ring, this.mat.rescue), kind: e.kind };
      case 'HOOK': {
        // The rope: a line from the thrower's hand to the anchor, plus a little hook at the end.
        const g = new THREE.Group();
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const line = new THREE.Line(geo, this.ropeMat);
        line.frustumCulled = false;
        const head = new THREE.Mesh(this.geo.torus, this.mat.stun);
        head.scale.setScalar(0.5);
        g.add(line, head);
        return { object: g, kind: e.kind };
      }
      case 'SLASH':
      case 'SHOT':
      case 'ORB':
      case 'SMASH':
      case 'REPAIR':
      case 'BOULDER':
      case 'FLAME':
      case 'MSHOT':
      case 'MIMIC_SHOT':
      case 'DARK_BOLT':
      case 'EXPLODE':
      case 'GATE_BREAK':
      case 'ENRAGE':
      case 'TORNADO':
      case 'THRUST':
      case 'BREATH':
      case 'GATE_HIT':
      case 'QUAKE':
        return { object: new THREE.Group(), kind: e.kind }; // particles (spawnFx / animate)
      case 'FIRE':
      default:
        return { object: new THREE.Group(), kind: e.kind }; // FIRE is drawn as a status mark
    }
  }

  private animate(d: Drawn, e: ElementEffect, dt: number, gameTime: number): void {
    const age = Math.max(0, gameTime - e.start);
    const life = Math.max(0.01, e.until - e.start);
    const f = Math.min(1, age / life);
    const o = d.object;
    if (this.skillFx.animate(o, e, age, f, dt) || this.classFx.animate(o, e, age, f, dt) || this.mountFx.animate(o, e, age, f, dt) || this.stormFx.animate(o, e, age, f, dt) || this.monsterFx.animate(o, e, age, f)) return;
    switch (d.kind) {
      case 'PILLAR': {
        const rise = Math.min(1, age / 0.25);
        const sink = Math.min(1, Math.max(0, (e.until - gameTime) / 0.3));
        const h = ELEMENT_FX.pillarHeight * Math.min(rise, sink);
        o.position.set(e.x, e.y + h - ELEMENT_FX.pillarHeight / 2, e.z);
        break;
      }
      case 'PUDDLE': {
        const r = ELEMENT_FX.puddleRadius * Math.min(1, age / 0.3);
        o.scale.set(r, 1, r);
        o.position.set(e.x, e.y + 0.03, e.z);
        break;
      }
      case 'POOL':
      case 'FIELD':
      case 'CLOUD': {
        const g = o as THREE.Group;
        const r = (e.y2 || ELEMENT_FX.puddleRadius) * Math.min(1, age / 0.3);
        g.position.set(e.x, e.y + 0.04, e.z);
        g.children[0]!.scale.set(r, 1, r);
        // Two rings rippling out, out of phase.
        for (let k = 1; k <= 2; k++) {
          const ph = (gameTime * 0.8 + k * 0.5) % 1;
          g.children[k]!.scale.setScalar(r * (0.2 + 0.85 * ph));
          g.children[k]!.position.y = 0.02;
        }
        const fx = this.fx;
        if (e.kind === 'POOL') {
          // Huyền Thủy bậc 4: the pool freezes over (y1 = 1).
          const ice = e.y1 >= 1;
          (g.children[0] as THREE.Mesh).material = ice ? this.iceMat : this.mat.puddle;
          for (let k = 1; k <= 2; k++) (g.children[k] as THREE.Mesh).material = ice ? this.iceRingMat : this.mat.wind;
          if (ice && !g.userData.iced) {
            g.userData.iced = true;
            fx.decal('circle_01', 0xdff8ff, { x: e.x, y: e.y + 0.1, z: e.z }, 0, 0, r, r * 2.4, 0.4);
            for (let k = 0; k < 12; k++) {
              const a = Math.random() * Math.PI * 2;
              const d = Math.random() * r;
              fx.sprite({ tex: 'star_01', color: 0xffffff, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.2, z: e.z + Math.sin(a) * d }, vel: { x: 0, y: 1.5, z: 0 }, life: 0.5, size: 0.6, size1: 0.1 });
            }
          }
        }
        const night = e.kind === 'CLOUD' && e.y1 >= 1;
        if (night) {
          // Hắc Dạ: shadow hands grab out of the dark; at the end it all pulls back in.
          if (f < 0.85 && Math.random() < dt * 3) {
            const a = Math.random() * Math.PI * 2;
            const d = Math.sqrt(Math.random()) * r * 0.85;
            this.ultFx.shadowHand(e.x + Math.cos(a) * d, e.y, e.z + Math.sin(a) * d);
          }
          if (f > 0.85) {
            const k = Math.max(0.05, (1 - f) / 0.15);
            g.children[0]!.scale.set(r * k, 1, r * k);
            if (!g.userData.collapsed) {
              g.userData.collapsed = true;
              this.ultFx.nightCollapse(e.x, e.y, e.z, r);
            }
          }
        }
        if (e.kind === 'FIELD' && Math.random() < dt * 22) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * r;
          const p = new THREE.Vector3(e.x + Math.cos(a) * d, e.y + 0.1, e.z + Math.sin(a) * d);
          fx.beam(p, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.8)), 0xfff27a, 0.35, 0.12);
        } else if (e.kind === 'CLOUD' && Math.random() < dt * (night ? 40 : 16)) {
          // Hắc Dạ (y1 = 1): darker, denser smoke and more eyes.
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * r;
          fx.sprite({ tex: 'smoke_01', color: night ? 0x120a20 : 0x2a1840, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.4 + (night ? Math.random() * 1.5 : 0), z: e.z + Math.sin(a) * d }, life: night ? 1.4 : 1.1, size: night ? 2.4 : 1.6, size1: night ? 4.5 : 3.2, vel: { x: 0, y: 0.5, z: 0 }, additive: false, opacity: night ? 0.85 : 0.75, spin: 1 });
          if (Math.random() < (night ? 0.3 : 0.15)) {
            // A pair of red eyes peeking out of the dark.
            const ex = e.x + Math.cos(a) * d * 0.6;
            const ez = e.z + Math.sin(a) * d * 0.6;
            for (const side of [-0.18, 0.18]) fx.sprite({ tex: 'light_01', color: 0xff2a2a, pos: { x: ex + side, y: e.y + 1.2, z: ez }, life: 0.6, size: 0.35, size1: 0.2 });
          }
        } else if (e.kind === 'POOL' && e.y1 >= 1 && Math.random() < dt * 10) {
          // Frost sparkle on the ice.
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * r;
          fx.sprite({ tex: 'star_01', color: 0xeaffff, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.12, z: e.z + Math.sin(a) * d }, life: 0.5, size: 0.05, size1: 0.4, vel: { x: 0, y: 0.2, z: 0 } });
        } else if (e.kind === 'POOL' && Math.random() < dt * 8) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * r;
          fx.sprite({ tex: 'circle_01', color: 0xbfe8ff, pos: { x: e.x + Math.cos(a) * d, y: e.y + 0.15, z: e.z + Math.sin(a) * d }, life: 0.5, size: 0.15, size1: 0.6, vel: { x: 0, y: 0.6, z: 0 } });
        }
        break;
      }
      case 'PORTAL': {
        const g = o as THREE.Group;
        const r = e.y2 || 1.5;
        g.position.set(e.x, e.y + 0.08, e.z);
        g.children[0]!.rotation.y = -gameTime * 3;
        g.children[0]!.scale.setScalar(r * (1 + Math.sin(gameTime * 6) * 0.05));
        g.children[1]!.scale.setScalar(r);
        if (Math.random() < dt * 12) this.fx.sprite({ tex: 'spark_01', color: 0xc77dff, pos: { x: e.x + (Math.random() - 0.5) * r, y: e.y + 0.2, z: e.z + (Math.random() - 0.5) * r }, life: 0.6, size: 0.3, size1: 0.05, vel: { x: 0, y: 2, z: 0 } });
        break;
      }
      case 'VORTEX': {
        // Lốc xoáy: rings of wind stacked up, leaves and dust spiralling.
        const r = e.y2 || 5;
        for (let k = 0; k < 3; k++) {
          if (Math.random() > dt * 30) continue;
          const a = gameTime * 6 + Math.random() * Math.PI * 2;
          const h = Math.random() * 5;
          const rr = 0.6 + (h / 5) * r * 0.45;
          this.fx.sprite({ tex: Math.random() < 0.5 ? 'twirl_01' : 'smoke_01', color: 0xdff8ff, pos: { x: e.x + Math.cos(a) * rr, y: e.y + h, z: e.z + Math.sin(a) * rr }, life: 0.4, size: 1.2, size1: 0.6, spin: 8, opacity: 0.7, additive: false });
          this.fx.sprite({ tex: 'spark_01', color: 0x7bd36a, pos: { x: e.x + Math.cos(a + 1) * rr, y: e.y + h, z: e.z + Math.sin(a + 1) * rr }, life: 0.5, size: 0.25, size1: 0.1, vel: { x: -Math.sin(a) * 4, y: 1.5, z: Math.cos(a) * 4 } });
        }
        break;
      }
      case 'FIREPATCH':
        if (Math.random() < dt * 10) this.fx.sprite({ tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f, pos: { x: e.x + (Math.random() - 0.5) * 1.2, y: e.y + 0.1, z: e.z + (Math.random() - 0.5) * 1.2 }, vel: { x: 0, y: 1.4, z: 0 }, life: 0.5, size: 0.7, size1: 0.2 });
        break;
      case 'WAVE':
      case 'PHOENIX': {
        // A wall of water / a bird of flame sweeping from (x, z) to (x2, z2).
        const p = Math.min(1, f * (e.kind === 'WAVE' ? 1.3 : 1.6));
        const hx = e.x + (e.x2 - e.x) * p;
        const hz = e.z + (e.z2 - e.z) * p;
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        for (let k = -3; k <= 3; k++) {
          if (Math.random() > 0.6) continue;
          const side = k * (e.kind === 'WAVE' ? 0.6 : 0.35);
          const sx = hx + Math.cos(yaw) * side;
          const sz = hz - Math.sin(yaw) * side;
          if (e.kind === 'WAVE') this.fx.sprite({ tex: 'smoke_01', color: 0x6fc8ff, pos: { x: sx, y: e.y + 0.5 + Math.random() * 1.5, z: sz }, life: 0.5, size: 1.4, size1: 2.4, vel: { x: 0, y: 1, z: 0 }, additive: false, opacity: 0.8 });
          else this.fx.sprite({ tex: 'flame_01', color: Math.abs(k) > 1 ? 0xff5a1a : 0xffd23f, pos: { x: sx, y: e.y + 1.2 + Math.abs(k) * 0.2, z: sz }, life: 0.45, size: 1.5, size1: 0.3, spin: 4 });
        }
        break;
      }
      case 'SHADOW':
      case 'CLONE': {
        const c = d.clone!;
        const g = c.model.group;
        if (age < 0.05) g.position.set(e.x, e.y, e.z);
        const k = Math.min(1, dt * 12);
        g.position.x += (e.x - g.position.x) * k;
        g.position.z += (e.z - g.position.z) * k;
        g.position.y = e.y;
        g.rotation.y = e.yaw;
        c.model.animate(dt, ELEMENT_FX.cloneSpeed, true);
        break;
      }
      case 'RESCUE': {
        const r = 0.8 + f * 0.6;
        o.scale.set(r, 1, r);
        o.position.set(e.x, e.y + 0.2 + f * 2.2, e.z);
        break;
      }
      case 'BUMP': {
        const r = 0.4 + 1.6 * f;
        o.scale.set(r, 1, r);
        o.position.set(e.x, e.y + 0.6, e.z);
        break;
      }
      case 'WIND': {
        const r = 0.5 + ELEMENT_FX.windRadius * f;
        o.scale.set(r, 1, r);
        o.position.set(e.x, e.y + 0.4, e.z);
        break;
      }
      case 'DARK': {
        const r = ELEMENT_FX.darkRadius * Math.min(1, f * 3);
        o.scale.set(r, 1, r);
        o.position.set(e.x, e.y + 0.05, e.z);
        break;
      }
      case 'HOOK': {
        const g = o as THREE.Group;
        const line = g.children[0] as THREE.Line;
        const head = g.children[1]!;
        const from = this.actorPos?.(e.owner);
        const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        // Shoot out quickly, then stay attached while being reeled in.
        const k = Math.min(1, age / 0.12);
        const ox = from ? from.x : e.x;
        const oy = from ? from.y + 1.2 : e.y1;
        const oz = from ? from.z : e.z;
        const hx = ox + (e.x2 - ox) * k;
        const hy = oy + (e.y2 - oy) * k;
        const hz = oz + (e.z2 - oz) * k;
        pos.setXYZ(0, ox, oy, oz);
        pos.setXYZ(1, hx, hy, hz);
        pos.needsUpdate = true;
        head.position.set(hx, hy, hz);
        g.visible = f < 0.95;
        break;
      }
      case 'TORNADO': {
        // Lốc Kiếm: a spinning column of wind flying along its path.
        const p = Math.min(1, f);
        const x = e.x + (e.x2 - e.x) * p;
        const z = e.z + (e.z2 - e.z) * p;
        for (let k = 0; k < 3; k++) {
          const a = gameTime * 14 + k * 2.1;
          const yy = 0.3 + k * 0.7;
          const r = 0.4 + k * 0.35;
          const tint = TORNADO_TINT[Math.round(e.y1)] ?? 0x7bffb0;
          this.fx.sprite({ tex: 'twirl_01', color: k === 1 ? 0xffffff : tint, pos: { x: x + Math.cos(a) * r, y: e.y + yy, z: z + Math.sin(a) * r }, life: 0.25, size: 0.9 + k * 0.4, size1: 0.3, spin: 8, opacity: 0.9, additive: false });
        }
        break;
      }
      case 'BREATH': {
        // Keep the fire stream going while the effect lives.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        for (let k = 0; k < 3; k++) {
          const a = yaw + (Math.random() - 0.5) * 0.9;
          const sp = 9 + Math.random() * 5;
          this.fx.sprite({
            tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f,
            pos: { x: e.x + Math.sin(yaw) * 1.6, y: 1.6, z: e.z + Math.cos(yaw) * 1.6 },
            vel: { x: Math.sin(a) * sp, y: -0.5 + Math.random(), z: Math.cos(a) * sp },
            life: 0.55 + Math.random() * 0.25, size: 0.8, size1: 2.8, spin: 2,
          });
        }
        break;
      }
      case 'SWAP':
      case 'BLINK': {
        const [a, b] = (o as THREE.Group).children as [THREE.Object3D, THREE.Object3D];
        const r = 0.6 + 1.2 * f;
        a.position.set(e.x, e.y + 0.1 + 1.5 * f, e.z);
        b.position.set(e.x2, e.y + 0.1 + 1.5 * f, e.z2);
        a.scale.set(r, 1, r);
        b.scale.set(r, 1, r);
        break;
      }
    }
  }

  /** One-shot particle bursts when an effect first appears. */
  private spawnFx(e: ElementEffect, state: MatchState): void {
    const fx = this.fx;
    // Ảnh Phân Thân: the shadow ninjas throw with their master.
    if (e.kind === 'SHURI') {
      for (const d of this.drawn.values()) {
        if (d.kind === 'SHADOW' && d.object.userData.ninja && d.object.userData.owner === e.owner) d.clone?.model.attack(true);
      }
    }
    // Level-5 variants first (the flash carries FX_ULT in y1).
    const local = e.owner === this.localId;
    if (e.kind === 'E_BURST' && elementFromCode(e.y1) === 'SWAP' && (e.y2 || 0) >= 8) this.ultFx.seal(e.x, e.y, e.z, e.y2);
    if (e.kind === 'CLOUD' && e.y1 >= 1) this.ultFx.nightBloom(e.x, e.y, e.z, e.y2 || 12);
    if (e.y1 === FX_ULT) {
      if (e.kind === 'BOLT') {
        this.ultFx.stormBolt(e.x, e.y, e.z, local);
        return;
      }
      if (e.kind === 'EXPLODE') {
        this.ultFx.shatter(e.x, e.y, e.z);
        return;
      }
      if (e.kind === 'BLINK') {
        this.ultFx.voidCut(e.x, e.y, e.z, e.x2, e.z2, e.y2, local);
        return;
      }
      if (e.kind === 'SWAP') this.ultFx.homePillar(e.x, e.y, e.z, e.x2, e.z2);
    }
    if (this.skillFx.handles(e.kind)) {
      this.skillFx.burst(e, this.localId);
      return;
    }
    if (this.classFx.handles(e.kind)) {
      this.classFx.burst(e, this.localId);
      return;
    }
    if (this.mountFx.handles(e.kind)) {
      this.mountFx.burst(e, this.localId);
      return;
    }
    if (this.stormFx.handles(e.kind)) {
      this.stormFx.burst(e, this.localId);
      return;
    }
    if (this.taijiFx.handles(e.kind)) {
      this.taijiFx.burst(e, this.localId, ORB_COLOR[state.players.get(e.owner)?.element ?? ''] ?? 0xd0b0ff);
      return;
    }
    if (this.monsterFx.handles(e.kind)) {
      this.monsterFx.burst(e, this.localId);
      return;
    }
    if (this.mysticFx.handles(e.kind)) {
      this.mysticFx.burst(e, this.localId);
      return;
    }
    if (this.honBinh.handles(e.kind)) {
      this.honBinh.burst(e);
      return;
    }
    switch (e.kind) {
      case 'EORB': {
        // Găng Nguyên Tố: an orb of the owner's element flies to where it bursts.
        const owner = state.players.get(e.owner);
        const color = ORB_COLOR[owner?.element ?? ''] ?? 0xd0b0ff;
        const from = new THREE.Vector3(e.x, e.y1 || 1, e.z);
        const to = new THREE.Vector3(e.x2, e.y2 || 1, e.z2);
        const giant = (owner?.weaponTier ?? 0) >= 3;
        this.weapons.tracer(from, to, color, giant ? 26 : 34, giant ? 2.4 : 1.2, giant ? 1.1 : 0.32);
        if (giant) {
          // The gathered orb: a big glowing ball riding the tracer.
          const ball = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture('light_01'), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
          ball.scale.setScalar(2.4);
          const life = Math.max(0.05, from.distanceTo(to) / 26);
          this.fx.custom(ball, life, (f) => {
            ball.position.lerpVectors(from, to, f);
          }, () => ball.material.dispose());
        }
        return;
      }
      case 'EBLAST': {
        const color = ORB_COLOR[state.players.get(e.owner)?.element ?? ''] ?? 0xd0b0ff;
        const r = e.y2 || 1.5;
        const y = e.y1 || 0.5;
        const delay = Math.hypot(e.x - (state.players.get(e.owner)?.x ?? e.x), e.z - (state.players.get(e.owner)?.z ?? e.z)) / 34;
        const burst = () => {
          this.fx.sprite({ tex: 'light_01', color, pos: { x: e.x, y, z: e.z }, life: 0.3, size: r * 0.6, size1: r * 2.4 });
          this.fx.decal('circle_01', color, { x: e.x, y: Math.max(0.06, y - 0.9), z: e.z }, 0, 0, 0.4, r * 2.2, 0.4, true, 0.8);
          this.fx.sparks({ x: e.x, y, z: e.z }, color, 6, 4);
        };
        if (delay < 0.03) burst();
        else {
          // Burst when the orb arrives.
          let done = false;
          this.fx.custom(new THREE.Object3D(), delay + 0.05, (_f, _dt, age) => {
            if (done || age < delay) return;
            done = true;
            burst();
          });
        }
        return;
      }
      case 'SHOT': {
        const owner = state.players.get(e.owner);
        // Inside Pháp Tướng: the shot leaves the giant's hand.
        const gs = this.giant(e.owner);
        const weapon = owner?.weapon ?? '';
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        // 3D shots carry absolute start/end heights (y1, y2); older flashes use the floor height.
        const has3d = e.y1 !== 0 || e.y2 !== 0;
        const from = this.tmpA.set(e.x + Math.sin(yaw) * 0.5 * gs, (has3d ? e.y1 : e.y + 0.75) + (gs - 1) * 1.1, e.z + Math.cos(yaw) * 0.5 * gs).clone();
        const to = this.tmpB.set(e.x2, has3d ? e.y2 : e.y + 0.75, e.z2).clone();
        // Owner unknown (dragon ballista, clones of a weaponless player): a plain gun shot.
        this.weapons.shot(e.owner, owner ? weapon : 'GUN', owner?.weaponTier ?? 0, from, to, e.owner === this.localId);
        break;
      }
      case 'SLASH': {
        // Inside Pháp Tướng the giant does the swinging (its strike draws the arc).
        if (this.giant(e.owner) > 1) break;
        const owner = state.players.get(e.owner);
        this.weapons.melee(e.owner, owner?.weapon ?? 'SWORD', owner?.weaponTier ?? 0, e.x, e.y, e.z, e.x2, e.z2, e.owner === this.localId);
        break;
      }
      case 'THRUST': {
        // Thương Xuyên Thấu: a long pink lance of light.
        const from = this.tmpA.set(e.x, e.y1 || e.y + 0.8, e.z).clone();
        const to = this.tmpB.set(e.x2, e.y2 || e.y + 0.8, e.z2).clone();
        fx.streak('trace_01', 0xff7bd5, from, to, 60, 6, 1.4, () => fx.sparks(to, 0xff9be0, 6, 3), 1.2);
        break;
      }
      case 'MSHOT': {
        // Monster arrow: red, real speed — you can see it coming and step aside.
        const from = this.tmpA.set(e.x, e.y1, e.z).clone();
        const to = this.tmpB.set(e.x2, e.y2, e.z2).clone();
        fx.streak('trace_01', 0xff4f3f, from, to, 26, 2.2, 0.8, () => fx.sparks(to, 0xff6a4f, 4, 2.5), 0.7);
        break;
      }
      case 'DARK_BOLT': {
        // Hắc Ám Pháp Vương: a slow violet orb (step out of its way), a dark ring where it will land.
        const from = this.tmpA.set(e.x, e.y1, e.z).clone();
        const to = this.tmpB.set(e.x2, e.y2, e.z2).clone();
        fx.decal('circle_01', 0x8a3aff, { x: e.x2, y: Math.max(0.08, e.y2 - 0.9), z: e.z2 }, 0, 0, 2.6, 3.4, from.distanceTo(to) / LORDS.lordBoltSpeed, false, 0.6);
        fx.streak('trace_01', 0xb07dff, from, to, LORDS.lordBoltSpeed, 1.4, 0.5, () => {
          fx.sprite({ tex: 'magic_01', color: 0x8a3aff, pos: to, life: 0.4, size: 1, size1: 3.2, spin: 4 });
          fx.sparks(to, 0xc08aff, 8, 4);
        }, 1.6);
        break;
      }
      case 'MIMIC_SHOT': {
        // Xạ Thủ Sao Chép: the copied weapon's look, at arrow speed (still dodgeable).
        const id = Number(e.owner.slice(1)) || 0;
        const w = mimicWeapon('MIMIC_SHOT', id);
        const look = MIMIC_SHOT_LOOK[w] ?? MIMIC_SHOT_LOOK.BOW!;
        const from = this.tmpA.set(e.x, e.y1, e.z).clone();
        const to = this.tmpB.set(e.x2, e.y2, e.z2).clone();
        this.weapons.muzzle(from, to.clone().sub(from).normalize(), look.color, look.glow);
        for (let k = 0; k < look.count; k++) {
          const end = k === 0 ? to : to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.4));
          fx.streak('trace_01', look.color, from, end, 26, look.length, look.width, () => {
            fx.sparks(end, look.color, 4, 2.5);
            if (w === 'STAFF') fx.sprite({ tex: 'light_01', color: look.color, pos: end, life: 0.3, size: 2.5, size1: 0.5 });
          }, look.glow);
        }
        break;
      }
      case 'EXPLODE': {
        shake(0.3);
        // Fireball + smoke + shock ring.
        const c = { x: e.x, y: e.y + 0.6, z: e.z };
        fx.sprite({ tex: 'light_01', color: 0xffc23f, pos: c, life: 0.35, size: 6, size1: 2 });
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const sp = 4 + Math.random() * 4;
          fx.sprite({
            tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f, pos: c,
            vel: { x: Math.cos(a) * sp, y: 1.5 + Math.random() * 3, z: Math.sin(a) * sp }, life: 0.5 + Math.random() * 0.3, size: 1.2, size1: 2.6, spin: 3,
          });
        }
        fx.smoke(c, 3, 8);
        fx.decal('circle_01', 0xffa040, { x: e.x, y: e.y + 0.12, z: e.z }, 0, 0, 1, 9, 0.45);
        fx.decal('scorch_01', 0x2a1a10, { x: e.x, y: e.y + 0.06, z: e.z }, Math.random() * 6, 0, 4, 4.5, 2, false, 0.75);
        break;
      }
      case 'ORB': {
        // Pháo Tay: a glowing shell arcs to the target and bursts.
        const from = this.tmpA.set(e.x, e.y1 || e.y + 1, e.z).clone();
        const to = this.tmpB.set(e.x2, e.y2 || e.y + 0.5, e.z2).clone();
        fx.streak('trace_01', 0xff8a2f, from, to, 34, 2.5, 1.1, () => {
          fx.sprite({ tex: 'light_01', color: 0xffc23f, pos: to, life: 0.3, size: 5, size1: 1.5 });
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            fx.sprite({ tex: 'flame_01', color: 0xff7a2f, pos: to, vel: { x: Math.cos(a) * 5, y: 2 + Math.random() * 2, z: Math.sin(a) * 5 }, life: 0.45, size: 1, size1: 2.2, spin: 3 });
          }
          fx.smoke(to, 2, 4);
          if (e.owner === this.localId) shake(0.18);
        }, 1.3);
        break;
      }
      case 'BOULDER': {
        // Máy bắn đá: a boulder lobbed toward the aim; the server's explosion lands with it.
        const from = this.tmpA.set(e.x, e.y1, e.z).clone();
        const to = this.tmpB.set(e.x2, 0.4, e.z2).clone();
        const dist = Math.hypot(e.x2 - e.x, e.z2 - e.z);
        const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
        rock.castShadow = true;
        fx.lob(rock, from, to, dist / ENGINE.speed, Math.min(9, dist * 0.25));
        if (e.owner === this.localId) shake(0.25);
        break;
      }
      case 'FLAME': {
        // Súng Phun Lửa: a short stream of flames in a cone.
        const yaw = Math.atan2(e.x2 - e.x, e.z2 - e.z);
        for (let k = 0; k < 5; k++) {
          const a = yaw + (Math.random() - 0.5) * 0.8;
          const sp = 9 + Math.random() * 4;
          fx.sprite({
            tex: Math.random() < 0.5 ? 'flame_01' : 'fire_01', color: Math.random() < 0.5 ? 0xff7a2f : 0xffc23f,
            pos: { x: e.x + Math.sin(yaw) * 0.8, y: e.y1 - 0.2, z: e.z + Math.cos(yaw) * 0.8 },
            vel: { x: Math.sin(a) * sp, y: Math.random(), z: Math.cos(a) * sp }, life: 0.45 + Math.random() * 0.2, size: 0.5, size1: 2, spin: 3,
          });
        }
        // Curling smoke at the tip and a few embers.
        if (Math.random() < 0.5) {
          const d = 5 + Math.random() * 2;
          this.fx.sprite({
            tex: 'smoke_01', color: 0x4a4048, pos: { x: e.x + Math.sin(yaw) * d, y: e.y1, z: e.z + Math.cos(yaw) * d },
            vel: { x: Math.sin(yaw) * 2, y: 1.5, z: Math.cos(yaw) * 2 }, life: 0.9, size: 1, size1: 2.6, additive: false, opacity: 0.45, spin: 1,
          });
        }
        fx.sprite({
          tex: 'spark_01', color: 0xffc23f, pos: { x: e.x + Math.sin(yaw) * 2, y: e.y1, z: e.z + Math.cos(yaw) * 2 },
          vel: { x: Math.sin(yaw) * 7 + (Math.random() - 0.5) * 3, y: 2 + Math.random() * 2, z: Math.cos(yaw) * 7 + (Math.random() - 0.5) * 3 }, gravity: 6, life: 0.6, size: 0.25, size1: 0.05,
        });
        break;
      }
      case 'REPAIR':
        // Hammering the gate back together: sparks and a little dust.
        fx.sparks({ x: e.x, y: 1.2, z: e.z }, 0xffd23f, 6, 3);
        fx.smoke({ x: e.x, y: 0.4, z: e.z }, 0.8, 1);
        break;
      case 'SMASH':
        // Búa Tạ: a shock ring, dust and stones (plus flying rocks and a crack).
        this.weapons.groundHit({ x: e.x, y: e.y + 0.05, z: e.z }, 1.8);
        fx.decal('circle_01', 0xffe0a0, { x: e.x, y: e.y + 0.1, z: e.z }, 0, 0, 0.6, 6, 0.4);
        fx.decal('scorch_01', 0x3a2a1a, { x: e.x, y: e.y + 0.05, z: e.z }, Math.random() * 6, 0, 2.6, 3.2, 1.6, false, 0.6);
        fx.smoke({ x: e.x, y: e.y + 0.3, z: e.z }, 1.8, 6);
        fx.sparks({ x: e.x, y: e.y + 0.3, z: e.z }, 0xc9a27e, 10, 5);
        shake(e.owner === this.localId ? 0.35 : 0.1);
        break;
      case 'GATE_BREAK': {
        shake(0.5);
        const c = { x: e.x, y: 1.4, z: e.z };
        fx.smoke(c, 4, 12);
        fx.sparks(c, 0xffb040, 16, 6);
        fx.sprite({ tex: 'light_01', color: 0xff5a2f, pos: c, life: 0.5, size: 7, size1: 2 });
        break;
      }
      case 'ENRAGE':
        fx.decal('magic_01', 0xff2a1a, { x: e.x, y: e.y + 0.2, z: e.z }, 0, 0, 2, 10, 0.8);
        fx.sprite({ tex: 'light_01', color: 0xff3b3b, pos: { x: e.x, y: e.y + 2.5, z: e.z }, life: 0.7, size: 4, size1: 9 });
        break;
      case 'HOOK':
        fx.sprite({ tex: 'star_01', color: 0xd9f6ff, pos: { x: e.x2, y: e.y2, z: e.z2 }, life: 0.35, size: 1.2, size1: 0.3 });
        break;
      case 'QUAKE':
        fx.decal('circle_01', 0xffa040, { x: e.x, y: e.y + 0.1, z: e.z }, 0, 0, 1, 13, 0.5);
        fx.decal('scorch_01', 0x2a1a10, { x: e.x, y: e.y + 0.05, z: e.z }, Math.random() * 6, 0, 5, 6, 1.5, false, 0.7);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          fx.smoke({ x: e.x + Math.cos(a) * 3, y: e.y + 0.3, z: e.z + Math.sin(a) * 3 }, 1.4, 1);
        }
        break;
      case 'GATE_HIT':
        fx.sparks({ x: e.x, y: 1.2, z: e.z - 0.6 }, 0xffb040, 4, 3);
        break;
      case 'BOLT':
        // A jagged bolt with branches (instead of a yellow pillar).
        fx.bolt({ x: e.x, y: e.y, z: e.z }, 0x9fd8ff);
        fx.sparks({ x: e.x, y: e.y + 0.3, z: e.z }, 0xfff27a, 8, 5);
        if (e.owner === this.localId) shake(0.06);
        break;
      case 'WIND':
        fx.decal('twirl_01', 0xdff8ff, { x: e.x, y: e.y + 0.4, z: e.z }, 0, 0, 2, ELEMENT_FX.windRadius * 2.2, 0.5, true, 0.8);
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          fx.sprite({ tex: k % 2 ? 'smoke_01' : 'spark_01', color: k % 2 ? 0xdff8ff : 0x7bd36a, pos: { x: e.x, y: e.y + 0.6, z: e.z }, vel: { x: Math.cos(a) * 9, y: 1.5, z: Math.sin(a) * 9 }, life: 0.5, size: k % 2 ? 1 : 0.3, size1: 0.2, additive: k % 2 === 0, opacity: 0.7, spin: 6 });
        }
        break;
      case 'PILLAR':
        fx.smoke({ x: e.x, y: e.y + 0.2, z: e.z }, 1.6, 5);
        break;
      case 'DARK':
        fx.sprite({ tex: 'magic_01', color: 0x7a4aff, pos: { x: e.x, y: e.y + 1, z: e.z }, life: 0.8, size: 2, size1: 7, spin: 1, opacity: 0.8 });
        for (let k = 0; k < 10; k++) {
          const a = Math.random() * Math.PI * 2;
          fx.sprite({ tex: 'smoke_01', color: 0x24143a, pos: { x: e.x + Math.cos(a) * 2, y: e.y + 0.5, z: e.z + Math.sin(a) * 2 }, life: 1.2, size: 2, size1: 3.5, vel: { x: Math.cos(a), y: 0.4, z: Math.sin(a) }, additive: false, opacity: 0.8, spin: 1 });
        }
        break;
      case 'BLINK':
      case 'SWAP':
        // Portal swirls at both ends.
        for (const [px, pz] of [[e.x, e.z], [e.x2, e.z2]] as const) fx.decal('magic_01', e.kind === 'BLINK' ? 0x9b7bff : 0xd27dff, { x: px, y: e.y + 0.1, z: pz }, Math.random() * 6, 0, 0.4, 2.6, 0.5);
        fx.sprite({ tex: 'magic_01', color: e.kind === 'BLINK' ? 0x9b7bff : 0xd27dff, pos: { x: e.x, y: e.y + 0.8, z: e.z }, life: 0.5, size: 1.5, size1: 0.2, spin: 4 });
        fx.sprite({ tex: 'magic_01', color: e.kind === 'BLINK' ? 0x9b7bff : 0xd27dff, pos: { x: e.x2, y: e.y + 0.8, z: e.z2 }, life: 0.5, size: 0.2, size1: 1.8, spin: -4 });
        break;
    }
  }

  private playCue(kind: string): void {
    if (kind === 'BOLT') audio.play('zap', 0.16);
    else if (kind === 'RESCUE') audio.play('pass', 0.2);
    else if (kind === 'PILLAR') audio.play('rumble', 0.2);
    else if (kind === 'SLASH') audio.play('whoosh', 0.12);
    else if (kind === 'SHOT') audio.play('zap', 0.08);
    else if (kind === 'BREATH') audio.play('rumble', 0.25);
    else if (kind === 'GATE_HIT') audio.play('rumble', 0.08);
    else if (kind === 'QUAKE') audio.play('rumble', 0.35);
    else if (kind === 'EXPLODE' || kind === 'GATE_BREAK') audio.play('rumble', 0.45);
    else if (kind === 'ENRAGE') audio.play('rumble', 0.3);
    else if (kind === 'HOOK') audio.play('whoosh', 0.2);
    else if (kind === 'MSHOT') audio.play('whoosh', 0.06);
    else if (kind === 'ZAP') audio.play('zap', 0.05);
    else if (kind === 'POP' || kind === 'SHATTER' || kind === 'SHOCK') audio.play('hit', 0.12);
    else if (kind === 'ESLASH' || kind === 'WIND_RING') audio.play('whoosh', 0.1);
    else if (kind === 'SPEAR_DROP' || kind === 'METEOR' || kind === 'DOOMSHOT' || kind === 'BLOOD_BURST') audio.play('rumble', 0.3);
    else if (kind === 'AWAKEN') audio.play('win', 0.2);
    else if (kind === 'NAPE') audio.play('hitCrit', 0.3);
    else if (kind === 'COLOSSUS_FALL') audio.play('rumble', 0.5);
    else if (kind === 'BULL_STOMP' || kind === 'CHARGE') audio.play('rumble', 0.25);
    else if (kind === 'HOWL') audio.play('whoosh', 0.3);
    else if (kind === 'MOUNT_FIRE') audio.play('whoosh', 0.2);
    else if (kind === 'FEATHER') audio.play('whoosh', 0.03);
    else if (kind === 'ROCK_HIT' || kind === 'BURROW' || kind === 'EMERGE') audio.play('rumble', 0.25);
    else if (kind === 'ROCK_THROW' || kind === 'BOMB_DROP' || kind === 'WEB' || kind === 'ECHO') audio.play('whoosh', 0.12);
    else if (kind === 'SOUL_BURST') audio.play('rumble', 0.4);
    else if (kind === 'HEAL_PULSE') audio.play('cast', 0.1);
    else if (kind === 'COCOON') audio.play('hit', 0.15);
    else if (kind === 'KICK' || kind === 'CHUNK_THROW') audio.play('rumble', 0.35);
    else if (kind === 'GRAB' || kind === 'TITAN_THROW' || kind === 'THORNS') audio.play('hit', 0.15);
    else if (kind === 'UNDYING') audio.play('cast', 0.2);
    else if (kind === 'SHARK_LEAP') audio.play('whoosh', 0.3);
    else if (kind === 'BRIDGE') audio.play('rumble', 0.3);
    else if (kind === 'SEAL' || kind === 'SWORD_RAIN') audio.play('rumble', 0.3);
    else if (kind === 'QUYEN') audio.play('hitCrit', 0.15);
    else if (kind === 'PUNCH') audio.play('hit', 0.1);
    else if (kind === 'GIANT_SWORD') audio.play('whoosh', 0.35);
    else if (kind === 'SKY_SWORD') audio.play('whoosh', 0.5);
    else if (kind === 'TD_PULL' || kind === 'TD_GROW') audio.play('cast', 0.5);
    else if (kind === 'BLOCK') audio.play('hit', 0.12);
    else if (kind === 'AVATAR_STRIKE') audio.play('whoosh', 0.2);
    else if (kind === 'TD_SWEEP' || kind === 'FIRE_RING' || kind === 'SHOCK_RING') audio.play('rumble', 0.35);
    else if (kind === 'TD_SWEEP_WARN' || kind === 'TD_CROSS' || kind === 'AXE_SPIN') audio.play('whoosh', 0.25);
    else if (kind === 'GATE') audio.play('cast', 0.1);
    else if (kind === 'FLYSWORD' || kind === 'SHURI') audio.play('whoosh', 0.12);
    else if (kind === 'SHURI2' || kind === 'SHURI3') audio.play('whoosh', 0.04);
    else if (kind === 'FUMA' || kind === 'SHURI_RAIN') audio.play('whoosh', 0.3);
    else if (kind === 'SHURI_BURST') audio.play('hitCrit', 0.18);
    else if (kind === 'EORB') audio.play('cast', 0.08);
    else if (kind === 'EBLAST') audio.play('hit', 0.06);
    else if (kind === 'E_DRAGON' || kind === 'E_VOLCANO') audio.play('rumble', 0.45);
    else if (kind === 'E_LAVA') audio.play('rumble', 0.2);
    else if (kind === 'E_RUBBLE') audio.play('rumble', 0.12);
    else if (kind === 'E_FLAME' || kind === 'E_GUST') audio.play('whoosh', 0.25);
    else if (kind === 'E_TEMPEST') audio.play('whoosh', 0.45);
    else if (kind === 'E_LAVA_BOMB') audio.play('whoosh', 0.08);
    else if (kind === 'E_STORM') audio.play('zap', 0.25);
    else if (kind === 'E_RIFT') audio.play('zap', 0.1);
    else if (kind === 'E_PRISON') audio.play('cast', 0.3);
    else if (kind === 'E_BUBBLE' || kind === 'E_IMMUNE' || kind === 'E_GHOST') audio.play('cast', 0.12);
    else if (kind === 'E_BURST') audio.play('hit', 0.15);
    else if (kind === 'E_GHOST_HIT') audio.play('hit', 0.08);
    else if (kind === 'E_TOSS') audio.play('hit', 0.06);
    else if (kind === 'E_ULT') audio.play('win', 0.3);
    else if (kind === 'WIND' || kind === 'BLINK' || kind === 'SWAP' || kind === 'BUMP') audio.play('whoosh', 0.16);
    else audio.play('cast', 0.12);
  }
}
