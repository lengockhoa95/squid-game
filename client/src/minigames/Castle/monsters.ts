import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { MonsterKind, MountId } from '@sp/shared';
import type { MaterialLibrary } from '../../core/MaterialLibrary.ts';
import type { CharacterBody } from '../../player/CharacterBody.ts';
import { taijiTexture } from '../../fx/taiji.ts';
import { COLOSSUS, MIMIC, MONSTERS, NAPE, THIEN_DE, WEAPONS, isMimic, isWeaponId } from '@sp/shared';
import { fxTexture } from '../../fx/Particles.ts';

/** Thiên Kiếp Sứ's height (a small Thiên Đế). */
const KIEP_HEIGHT = 3.2;
import { ARMOR_CHARACTER, COLOSSUS_CHARACTER, MINOTAUR_CHARACTER, TITAN_L_CHARACTER, TITAN_S_CHARACTER, createNamedBody, createWeaponModel } from '../../player/characters.ts';

/**
 * Quaternius "LowPoly Animated Monsters" (CC0) loaded from FBX once per page, then cloned.
 * Models come in centimetres with different proportions, so each is scaled to a target height.
 */

const BASE = `${import.meta.env.BASE_URL ?? '/'}models/monsters/`;

type FbxKind = 'SLIME' | 'SKELETON' | 'BAT' | 'DRAGON' | 'HORSE' | 'WOLF' | 'BULL' | 'EAGLE'
  | 'WASP' | 'SKULL' | 'GHOST' | 'SPIDER' | 'THROWER' | 'SHAMAN' | 'MOLE' | 'YETI';
const FILES: Record<FbxKind, { file: string; height: number; glb?: boolean; tex?: string }> = {
  SLIME: { file: 'Slime', height: 0.9 },
  SKELETON: { file: 'Skeleton', height: 1.6 },
  BAT: { file: 'Bat', height: 0.9 },
  DRAGON: { file: 'Dragon', height: 6 },
  // Mounts (Quaternius Farm Animals / Animal Pack Vol.2, CC0).
  HORSE: { file: '../mounts/Horse', height: 1.75 },
  WOLF: { file: '../mounts/Wolf', height: 1.15 },
  BULL: { file: '../mounts/Cow', height: 1.7 },
  EAGLE: { file: '../mounts/Eagle', height: 3.2 },
  // Quái đặc biệt: Quaternius "Cute Animated Monsters" (CC0, texture next to the FBX) and an alien bug (CC0).
  WASP: { file: 'cute/Bee', height: 0.9, tex: 'cute/Bee_Texture.png' },
  SKULL: { file: 'cute/Skull', height: 1.1, tex: 'cute/Skull_Texture.png' },
  GHOST: { file: 'cute/Ghost', height: 1.6, tex: 'cute/Ghost_Texture.png' },
  THROWER: { file: 'cute/Cyclops', height: 3.2, tex: 'cute/Cyclops_Texture.png' },
  SHAMAN: { file: 'cute/Demon', height: 1.7, tex: 'cute/Demon_Texture.png' },
  MOLE: { file: 'cute/Crab', height: 0.9, tex: 'cute/Crab_Texture.png' },
  YETI: { file: 'cute/Yeti', height: 3, tex: 'cute/Yeti_Texture.png' },
  SPIDER: { file: 'Spider', height: 1, glb: true },
};
/** Heights of kinds that share a model at another size. */
const SIZE: Partial<Record<string, number>> = { SPIDERLING: 0.5, WOLF: 1.2, WOLF_ALPHA: 1.75, SPIDER_QUEEN: 3.2, WOLF_KING: 3.4, DARK_LORD: 4.2 };
/** Bosses built from other models: Vua Slime = a giant golden slime with a crown. */
const SLIME_KING_HEIGHT = 2.8;

/** Clip names inside the FBX files (suffix after "Armature|Kind_"). */
const CLIPS: Record<FbxKind, Record<'move' | 'attack' | 'idle' | 'die' | 'breath', string>> = {
  SLIME: { move: 'Walk', attack: 'Attack', idle: 'Idle', die: 'Death', breath: 'Attack' },
  SKELETON: { move: 'Running', attack: 'Attack', idle: 'Idle', die: 'Death', breath: 'Attack' },
  BAT: { move: 'Flying', attack: 'Attack', idle: 'Flying', die: 'Death', breath: 'Attack2' },
  DRAGON: { move: 'Flying', attack: 'Attack', idle: 'Flying', die: 'Death', breath: 'Attack2' },
  HORSE: { move: 'Run', attack: 'Jump', idle: 'Idle', die: 'Death', breath: 'Idle' },
  WOLF: { move: 'Walking', attack: 'Walking', idle: 'Idle', die: 'Idle', breath: 'Idle' },
  BULL: { move: 'Run', attack: 'Jump', idle: 'Idle', die: 'Death', breath: 'Idle' },
  EAGLE: { move: 'Flying', attack: 'Flying', idle: 'Flying', die: 'Flying', breath: 'Flying' },
  WASP: { move: 'Flying', attack: 'Bite_Front', idle: 'Flying', die: 'Death', breath: 'Flying' },
  SKULL: { move: 'Idle', attack: 'Bite_Front', idle: 'Idle', die: 'Death', breath: 'Idle' },
  GHOST: { move: 'Walk', attack: 'Bite_Front', idle: 'Idle', die: 'Death', breath: 'Idle' },
  THROWER: { move: 'Walk', attack: 'Bite_Front', idle: 'Idle', die: 'Death', breath: 'Bite_InPlace' },
  SHAMAN: { move: 'Walk', attack: 'Yes', idle: 'Idle', die: 'Death', breath: 'Dance' },
  MOLE: { move: 'Walk', attack: 'Bite_Front', idle: 'Idle', die: 'Death', breath: 'Jump' },
  YETI: { move: 'Walk', attack: 'Bite_Front', idle: 'Idle', die: 'Death', breath: 'Idle' },
  SPIDER: { move: 'Run', attack: 'Attack.000', idle: 'Idle', die: 'Idle', breath: 'Attack.001' },
};

interface Loaded {
  object: THREE.Group;
  clips: THREE.AnimationClip[];
  scale: number;
}

const library = new Map<FbxKind, Loaded>();
let loading: Promise<void> | null = null;

/**
 * One draw call per distinct material instead of per geometry group: some models (the bat) come
 * split into ~100 groups over a handful of identical-looking materials. Equal materials are merged,
 * then each material's triangles are made contiguous with a single group.
 */
function mergeMaterialGroups(mesh: THREE.Mesh): void {
  const geo = mesh.geometry;
  if (!Array.isArray(mesh.material) || geo.groups.length < 2) return;
  const mats = mesh.material as THREE.Material[];
  const keyOf = (m: THREE.Material) => {
    const p = m as THREE.MeshPhongMaterial;
    return `${m.type}|${p.color?.getHex() ?? ''}|${p.map?.uuid ?? ''}|${m.transparent}|${m.opacity}|${m.side}|${p.emissive?.getHex() ?? ''}`;
  };
  const uniq: THREE.Material[] = [];
  const keyIndex = new Map<string, number>();
  const remap = mats.map((m) => {
    const k = keyOf(m);
    let i = keyIndex.get(k);
    if (i === undefined) {
      i = uniq.length;
      uniq.push(m);
      keyIndex.set(k, i);
    }
    return i;
  });
  // Non-indexed geometry (FBX): vertex i is index i.
  const src = geo.index?.array ?? null;
  const length = src ? src.length : geo.getAttribute('position').count;
  const per: number[][] = uniq.map(() => []);
  for (const g of geo.groups) {
    const into = per[remap[g.materialIndex ?? 0] ?? 0]!;
    const end = Math.min(length, g.start + g.count);
    for (let i = g.start; i < end; i++) into.push(src ? src[i]! : i);
  }
  const total = per.reduce((n, a) => n + a.length, 0);
  const out = length > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  geo.clearGroups();
  let at = 0;
  per.forEach((list, mi) => {
    if (list.length === 0) return;
    out.set(list, at);
    geo.addGroup(at, list.length, mi);
    at += list.length;
  });
  geo.setIndex(new THREE.BufferAttribute(out, 1));
  mesh.material = uniq.length === 1 ? uniq[0]! : uniq;
  if (uniq.length === 1) geo.clearGroups();
}

export function loadMonsters(): Promise<void> {
  loading ??= (async () => {
    const loader = new FBXLoader();
    const gltf = new GLTFLoader();
    const textures = new THREE.TextureLoader();
    await Promise.allSettled(
      (Object.keys(FILES) as FbxKind[]).map(async (kind) => {
        const f = FILES[kind];
        let object: THREE.Group;
        if (f.glb) {
          const g = await gltf.loadAsync(`${BASE}${f.file}.glb`);
          object = g.scene;
          object.animations = g.animations;
        } else object = await loader.loadAsync(`${BASE}${f.file}.fbx`);
        if (f.tex) {
          // The texture sits next to the FBX (not linked inside it).
          const map = await textures.loadAsync(`${BASE}${f.tex}`);
          map.colorSpace = THREE.SRGBColorSpace;
          object.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            for (const mt of [mesh.material].flat() as THREE.MeshPhongMaterial[]) {
              mt.map = map;
              if (mt.color) mt.color.setHex(0xffffff);
              mt.needsUpdate = true;
            }
          });
        }
        const box = new THREE.Box3().setFromObject(object);
        const height = Math.max(0.01, box.max.y - box.min.y);
        object.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          o.castShadow = true;
          mergeMaterialGroups(o as THREE.Mesh);
        });
        library.set(kind, { object, clips: object.animations, scale: FILES[kind].height / height });
      }),
    );
  })();
  return loading;
}

export type MonsterAnim = 'move' | 'attack' | 'idle' | 'die' | 'breath' | 'charge';

/** One monster on screen: model clone, its mixer, and a simple clip switcher. */
export class MonsterModel {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<MonsterAnim, THREE.AnimationAction>();
  private current: MonsterAnim | null = null;
  private fallbackGeo: THREE.BufferGeometry | null = null;

  /** Minotaur: a big Kenney character (the maze's minotaur) animated through CharacterBody. */
  private body: CharacterBody | null = null;
  private bodyAnim: MonsterAnim = 'move';
  private readonly ownedMaterials: THREE.Material[] = [];

  /** Which model this is (mounts speed up their run cycle). */
  kind: FbxKind = 'SLIME';
  /** Elite / enraged tint target (lerped onto cloned materials). */
  private tinted: THREE.MeshPhongMaterial[] = [];
  private readonly baseColors: THREE.Color[] = [];

  constructor(kind: MonsterKind | Exclude<MountId, 'SWORD'>, fallbackMaterial: THREE.Material, materials?: MaterialLibrary, opts: { mount?: boolean; weapon?: string } = {}) {
    if (kind === 'COLOSSUS' && materials) {
      const body = createNamedBody(materials, COLOSSUS_CHARACTER);
      if (body) {
        this.body = body;
        this.bodySpeed = 1.3;
        body.group.scale.setScalar(COLOSSUS.height / 1.14);
        this.root.add(body.group);
        this.stoneSkin(body.group);
        this.giantDetails(COLOSSUS.height, MONSTERS.COLOSSUS.radius, 0xffe14a);
        return;
      }
    }
    if (kind === 'THIEN_DE' && materials) {
      // Thiên Đế: a giant golden knight, half see-through, with twin long swords.
      const body = createNamedBody(materials, ARMOR_CHARACTER);
      if (body) {
        this.body = body;
        this.bodySpeed = 1.6;
        body.setWeapon('obj:LongSword', 5);
        const gold = new THREE.MeshLambertMaterial({ color: 0xffe9a0, emissive: 0xffb020, emissiveIntensity: 0.55, transparent: true, opacity: 0.82 });
        const blade = new THREE.MeshBasicMaterial({ color: 0xfff6d0, transparent: true, opacity: 0.9 });
        this.ownedMaterials.push(gold, blade);
        body.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const inWeapon = (() => {
            let x: THREE.Object3D | null = o;
            while (x) {
              if (x.name === 'weapon-holder' || (x.parent && x.parent.name.startsWith('arm-') && x !== o)) return true;
              x = x.parent;
            }
            return false;
          })();
          m.material = inWeapon ? blade : gold;
          this.tinted.push(m.material as unknown as THREE.MeshPhongMaterial);
          this.baseColors.push((m.material as THREE.MeshLambertMaterial).color.clone());
        });
        body.group.scale.setScalar(THIEN_DE.height / 1.14);
        this.root.add(body.group);
        // Thái Cực behind its back: a great yin-yang wheel with the eight trigrams, turning slowly.
        const wheelGeo = new THREE.PlaneGeometry(1, 1);
        this.extraGeo.push(wheelGeo);
        const wheelMat = new THREE.MeshBasicMaterial({ map: taijiTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
        this.ownedMaterials.push(wheelMat);
        const halo = new THREE.Mesh(wheelGeo, wheelMat);
        halo.scale.setScalar(THIEN_DE.height * 0.95);
        halo.position.set(0, THIEN_DE.height * 0.62, -1.6);
        halo.name = 'halo';
        this.halo = halo;
        this.root.add(halo);
        return;
      }
    }
    if (kind === 'THIEN_KIEP' && materials) {
      // Thiên Kiếp Sứ: a small violet-gold Thiên Đế, floating, a ring of element orbs behind it.
      const body = createNamedBody(materials, ARMOR_CHARACTER);
      if (body) {
        this.body = body;
        this.bodySpeed = 1.4;
        body.setWeapon('proc:gauntlet', 4);
        const robe = new THREE.MeshLambertMaterial({ color: 0xd8c2ff, emissive: 0x7a3aff, emissiveIntensity: 0.55, transparent: true, opacity: 0.88 });
        this.ownedMaterials.push(robe);
        body.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.material = robe;
          this.tinted.push(m.material as unknown as THREE.MeshPhongMaterial);
          this.baseColors.push(robe.color.clone());
        });
        body.group.scale.setScalar(KIEP_HEIGHT / 1.14);
        this.root.add(body.group);
        // The orb ring (Vạn Tượng Thần Thủ's), one colour per element, turning behind it.
        const ring = new THREE.Group();
        ring.name = 'kiepRing';
        ring.position.set(0, KIEP_HEIGHT * 0.62, -0.7);
        const colors = [0xff7a2f, 0x3a9fff, 0xfff27a, 0x7bffb0, 0xc9a27e, 0x8a5aff];
        colors.forEach((c, i) => {
          const a = (i / colors.length) * Math.PI * 2;
          const mat = new THREE.SpriteMaterial({ map: fxTexture('light_01'), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
          this.ownedMaterials.push(mat);
          const orb = new THREE.Sprite(mat);
          orb.scale.setScalar(0.7);
          orb.position.set(Math.cos(a) * 1.1, Math.sin(a) * 1.1, 0);
          ring.add(orb);
        });
        this.root.add(ring);
        this.halo = ring; // spun like Thiên Đế's halo
        return;
      }
    }
    if (isMimic(kind) && materials) {
      // Kẻ Sao Chép: a small golden double (Thiên Đế's look) holding its copied weapon as it is.
      const body = createNamedBody(materials, ARMOR_CHARACTER);
      if (body) {
        this.body = body;
        this.bodySpeed = kind === 'MIMIC_L' ? 2 : 3.2;
        const shooter = kind === 'MIMIC_SHOT';
        const gold = new THREE.MeshLambertMaterial({
          color: shooter ? 0xfff2c0 : 0xffe08a, emissive: kind === 'MIMIC_L' ? 0xff8a20 : 0xffb020, emissiveIntensity: 0.3, transparent: true, opacity: 0.86,
        });
        this.ownedMaterials.push(gold);
        body.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.material = gold;
        });
        this.tinted.push(gold as unknown as THREE.MeshPhongMaterial);
        this.baseColors.push(gold.color.clone());
        const w = opts.weapon && isWeaponId(opts.weapon) ? opts.weapon : 'SWORD';
        body.setWeapon(WEAPONS[w].model, 1);
        this.mimic = { ranged: WEAPONS[w].ranged, t: 0 };
        body.group.scale.setScalar((kind === 'MIMIC_L' ? MIMIC.heightL : MIMIC.height) / 1.14);
        this.root.add(body.group);
        return;
      }
    }
    if ((kind === 'TITAN_S' || kind === 'TITAN_L') && materials) {
      const body = createNamedBody(materials, kind === 'TITAN_S' ? TITAN_S_CHARACTER : TITAN_L_CHARACTER);
      if (body) {
        const h = NAPE[kind]!.height;
        this.body = body;
        this.bodySpeed = kind === 'TITAN_S' ? 5 : 1.6;
        body.group.scale.setScalar(h / 1.14);
        this.root.add(body.group);
        this.fleshSkin(body.group);
        this.giantDetails(h, MONSTERS[kind].radius, 0xff4a2a, kind === 'TITAN_L' ? 0.71 : 0.66);
        return;
      }
    }
    if (kind === 'MINOTAUR' && materials) {
      const body = createNamedBody(materials, MINOTAUR_CHARACTER);
      if (body) {
        this.body = body;
        body.group.scale.setScalar(3);
        this.root.add(body.group);
        return;
      }
    }
    // New monster kinds reuse the Quaternius models with their own colours and props.
    const fbx: FbxKind =
      kind === 'SLIME_KING' || kind === 'BOMBER' ? 'SLIME'
        : kind === 'MINOTAUR' || kind === 'COLOSSUS' || kind === 'ARCHER' || kind === 'SHIELD' ? 'SKELETON'
          : kind === 'SPIDERLING' || kind === 'SPIDER_QUEEN' ? 'SPIDER'
            : kind === 'WOLF_ALPHA' || kind === 'WOLF_KING' ? 'WOLF'
            : kind === 'DARK_LORD' ? 'SHAMAN'
            : kind === 'TITAN_S' || kind === 'TITAN_L' || kind === 'THIEN_DE' || kind === 'THIEN_KIEP' || kind === 'MIMIC' || kind === 'MIMIC_SHOT' || kind === 'MIMIC_L' ? 'SKELETON' // fallback if the Kenney body is missing
              : kind;
    this.kind = fbx;
    const height = kind === 'SLIME_KING' ? SLIME_KING_HEIGHT : kind === 'MINOTAUR' ? 4 : kind === 'COLOSSUS' ? COLOSSUS.height : SIZE[kind] ?? FILES[fbx].height;
    const loaded = library.get(fbx);
    if (!loaded) {
      // Not loaded (yet / failed): a coloured blob so the game stays playable.
      this.fallbackGeo = new THREE.SphereGeometry(height / 2, 8, 6);
      const blob = new THREE.Mesh(this.fallbackGeo, fallbackMaterial);
      blob.position.y = height / 2;
      this.root.add(blob);
      return;
    }
    const model = SkeletonUtils.clone(loaded.object);
    model.scale.setScalar((loaded.scale * height) / FILES[fbx].height);
    // The wolf is modelled along x: turn it to face +z like everything else.
    if (fbx === 'WOLF') model.rotation.y = -Math.PI / 2;
    if (fbx === 'EAGLE') model.rotation.y = Math.PI;
    this.root.add(model);
    this.ownMaterials(model);
    if (kind === 'SLIME_KING') this.crown(model, height);
    if (kind === 'ARCHER') this.archer(model);
    if (kind === 'SHIELD') this.shield(height);
    if (kind === 'BOMBER') this.bomb(height);
    if (kind === 'SHAMAN' || kind === 'DARK_LORD') this.staff(height);
    if (kind === 'THROWER') this.boulder(height);
    if (kind === 'SKULL') this.skullBomb();
    if (kind === 'SPIDERLING') this.recolor(0x8a4ad6, 0.35);
    // Đêm Sói: grey wild wolves; the alpha is near-black with a red glow.
    if (kind === 'WOLF' && !opts.mount) this.recolor(0x4a4a58, 0.45);
    if (kind === 'WOLF_ALPHA') this.recolor(0x1a1a22, 0.8, 0xff2a1a, 0.18);
    // The new mid bosses: a near-black queen with a violet glow, a silver wolf king, a dark lord.
    if (kind === 'SPIDER_QUEEN') this.recolor(0x2a1a3a, 0.7, 0xb07dff, 0.3);
    if (kind === 'WOLF_KING') this.recolor(0xdfe6f0, 0.6, 0x9fe8ff, 0.25);
    if (kind === 'DARK_LORD') this.recolor(0x4a2a6a, 0.4, 0x8a3aff, 0.18);
    if (kind === 'GHOST') this.recolor(0xdff4ff, 0.3, 0x6a9aff, 0.25);
    this.mixer = new THREE.AnimationMixer(model);
    for (const anim of ['move', 'attack', 'idle', 'die', 'breath'] as const) {
      const suffix = `_${CLIPS[fbx][anim]}`;
      const clip = loaded.clips.find((c) => c.name === CLIPS[fbx][anim] || c.name.endsWith(suffix) || c.name.endsWith(`|${CLIPS[fbx][anim]}`));
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (anim === 'die') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(anim, action);
    }
    this.play('move');
  }

  /** Own copies of the model's materials (tints per monster without touching the shared ones). */
  private ownMaterials(model: THREE.Object3D): void {
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
        const c = mt.clone() as THREE.MeshPhongMaterial;
        this.ownedMaterials.push(c);
        if (c.color) {
          this.tinted.push(c);
          this.baseColors.push(c.color.clone());
        }
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
    });
  }

  /** Extra parts (mount armour, horns, wings…): owned and disposed with the model. */
  addPart(part: THREE.Object3D, geos: readonly THREE.BufferGeometry[], mats: readonly THREE.Material[]): void {
    this.root.add(part);
    this.extraGeo.push(...geos);
    this.ownedMaterials.push(...mats);
  }

  /** The loaded model inside root (for measuring); null for fallbacks / Kenney bodies. */
  get model(): THREE.Object3D | null {
    return this.mixer ? (this.mixer.getRoot() as THREE.Object3D) : null;
  }

  /** See-through (Hồn Ma): opacity of its own materials. */
  setOpacity(o: number): void {
    for (const m of this.ownedMaterials) {
      if (m.opacity === o) continue;
      m.transparent = o < 1;
      m.opacity = o;
      m.depthWrite = o >= 0.9;
    }
  }

  /** Make the current tint the new base colour (so elite / hit tints start from it), plus a glow. */
  recolor(color: number, amount: number, glow = 0, glowAmount = 0): void {
    this.tint(color, amount);
    for (let i = 0; i < this.baseColors.length; i++) this.baseColors[i]!.copy(this.tinted[i]!.color);
    if (glowAmount > 0) this.glow(glow, glowAmount);
  }

  /** Shift every colour toward `color` by `amount` (0 = original). */
  tint(color: number, amount: number): void {
    const target = new THREE.Color(color);
    this.tinted.forEach((m, i) => m.color.copy(this.baseColors[i]!).lerp(target, amount));
  }

  /** Glow (elites, enraged bosses): emissive colour. */
  glow(color: number, amount: number): void {
    for (const m of this.tinted) if (m.emissive) m.emissive.setHex(color).multiplyScalar(amount);
  }

  private archer(model: THREE.Object3D): void {
    this.tint(0x4f7a3a, 0.45);
    for (let i = 0; i < this.baseColors.length; i++) this.baseColors[i]!.copy(this.tinted[i]!.color);
    const bow = createWeaponModel('weapon-bow');
    if (!bow) return;
    bow.scale.setScalar(2.2);
    bow.position.set(0.45, 0.7, 0.25);
    this.root.add(bow);
    void model;
  }

  private shield(height: number): void {
    this.tint(0x6a8cc8, 0.45);
    for (let i = 0; i < this.baseColors.length; i++) this.baseColors[i]!.copy(this.tinted[i]!.color);
    const steel = new THREE.MeshLambertMaterial({ color: 0x9fb3d6, emissive: 0x101828 });
    const trim = new THREE.MeshLambertMaterial({ color: 0xffd23f });
    this.ownedMaterials.push(steel, trim);
    const geo = new THREE.BoxGeometry(0.9, 1.1, 0.12);
    const boss = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10).rotateX(Math.PI / 2);
    this.extraGeo.push(geo, boss);
    const plate = new THREE.Mesh(geo, steel);
    plate.position.set(0, height * 0.45, 0.45);
    const knob = new THREE.Mesh(boss, trim);
    knob.position.set(0, height * 0.45, 0.53);
    this.root.add(plate, knob);
  }

  private bomb(height: number): void {
    this.tint(0xd8452f, 0.5);
    for (let i = 0; i < this.baseColors.length; i++) this.baseColors[i]!.copy(this.tinted[i]!.color);
    const black = new THREE.MeshLambertMaterial({ color: 0x222228 });
    const fuse = new THREE.MeshBasicMaterial({ color: 0xffb040 });
    this.ownedMaterials.push(black, fuse);
    const ball = new THREE.SphereGeometry(0.28, 10, 8);
    const spark = new THREE.SphereGeometry(0.07, 6, 4);
    this.extraGeo.push(ball, spark);
    const b = new THREE.Mesh(ball, black);
    b.position.y = height + 0.15;
    const s = new THREE.Mesh(spark, fuse);
    s.position.set(0.1, height + 0.48, 0);
    this.root.add(b, s);
  }

  /** Pháp Sư Hắc Ám: a staff with a glowing violet orb. */
  private staff(height: number): void {
    const wood = new THREE.MeshLambertMaterial({ color: 0x4a2a1a });
    const orb = new THREE.MeshBasicMaterial({ color: 0xc77dff });
    this.ownedMaterials.push(wood, orb);
    const stick = new THREE.CylinderGeometry(0.04, 0.05, height * 1.1, 6);
    const ball = new THREE.IcosahedronGeometry(0.16, 1);
    this.extraGeo.push(stick, ball);
    const s = new THREE.Mesh(stick, wood);
    s.position.set(0.62, height * 0.55, 0.1);
    const b = new THREE.Mesh(ball, orb);
    b.position.set(0.62, height * 1.12, 0.1);
    this.root.add(s, b);
  }

  /** Khổng Lồ Một Mắt: a boulder held over its head. */
  private boulder(height: number): void {
    const rock = new THREE.MeshLambertMaterial({ color: 0x8a7a68, flatShading: true });
    this.ownedMaterials.push(rock);
    const g = new THREE.DodecahedronGeometry(0.6, 0);
    this.extraGeo.push(g);
    const r = new THREE.Mesh(g, rock);
    r.position.set(0, height + 0.35, 0);
    r.name = 'boulder';
    this.root.add(r);
  }

  /** Đầu Lâu Bom: a lit bomb hanging under the skull. */
  private skullBomb(): void {
    const black = new THREE.MeshLambertMaterial({ color: 0x222228 });
    const fuse = new THREE.MeshBasicMaterial({ color: 0xffb040 });
    this.ownedMaterials.push(black, fuse);
    const ball = new THREE.SphereGeometry(0.22, 10, 8);
    const spark = new THREE.SphereGeometry(0.06, 6, 4);
    this.extraGeo.push(ball, spark);
    const b = new THREE.Mesh(ball, black);
    b.position.y = -0.2;
    const s = new THREE.Mesh(spark, fuse);
    s.position.set(0.12, 0.02, 0);
    b.add(s);
    this.root.add(b);
  }

  /** Golden tint + a crown for the slime king. */
  private crown(model: THREE.Object3D, height: number): void {
    this.tint(0xffc23f, 0.55);
    for (let i = 0; i < this.baseColors.length; i++) this.baseColors[i]!.copy(this.tinted[i]!.color);
    void model;
    const gold = new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0x553300 });
    this.ownedMaterials.push(gold);
    this.fallbackGeo = new THREE.CylinderGeometry(0.55, 0.45, 0.45, 6, 1, true);
    const ring = new THREE.Mesh(this.fallbackGeo, gold);
    ring.position.y = height * 0.92;
    this.root.add(ring);
    const spikeGeo = new THREE.ConeGeometry(0.12, 0.4, 4);
    this.extraGeo.push(spikeGeo);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(spikeGeo, gold);
      spike.position.set(Math.cos(a) * 0.5, height * 0.92 + 0.4, Math.sin(a) * 0.5);
      this.root.add(spike);
    }
  }

  private readonly extraGeo: THREE.BufferGeometry[] = [];
  /** Walk cycle speed for big bodies (the giant strides slowly). */
  private bodySpeed = 3;
  /** Cự Nhân's nape crystal (pulses). */
  private nape: THREE.Mesh | null = null;
  private time = 0;
  /** Thiên Đế's halo (found once, not searched every frame). */
  private halo: THREE.Object3D | null = null;
  /** Kẻ Sao Chép: its weapon is ranged; time since its last swing / shot. */
  private mimic: { ranged: boolean; t: number } | null = null;

  /** Stone skin with a molten glow (own material copies; tint / glow / hit flash work on them). */
  private stoneSkin(group: THREE.Object3D): void {
    const stone = new THREE.Color(0x7d6d64);
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
        const c = mt.clone() as THREE.MeshStandardMaterial;
        this.ownedMaterials.push(c);
        // A statue: no painted texture, one stone colour (slightly varied per part).
        c.map = null;
        if (c.color) {
          c.color.copy(stone).offsetHSL(0, 0, (this.tinted.length % 3) * 0.04 - 0.04);
          this.tinted.push(c as unknown as THREE.MeshPhongMaterial);
          this.baseColors.push(c.color.clone());
        }
        if (c.emissive) c.emissive.setHex(0x2a0c04);
        c.needsUpdate = true;
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
      mesh.castShadow = true;
    });
  }

  /** Titans: flushed, slightly glowing skin (own material copies). */
  private fleshSkin(group: THREE.Object3D): void {
    const flesh = new THREE.Color(0xd98a6a);
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
        const c = mt.clone() as THREE.MeshStandardMaterial;
        this.ownedMaterials.push(c);
        // One flushed skin colour, slightly varied per part (no painted clothes: a titan).
        c.map = null;
        c.needsUpdate = true;
        if (c.color) {
          c.color.copy(flesh).offsetHSL(0, 0, (this.tinted.length % 3) * 0.035 - 0.035);
          this.tinted.push(c as unknown as THREE.MeshPhongMaterial);
          this.baseColors.push(c.color.clone());
        }
        if (c.emissive) c.emissive.setHex(0x2a0806);
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
      mesh.castShadow = true;
    });
  }

  /** Glowing eyes and the weak spot on the nape (a bright crystal with a halo). */
  private giantDetails(H: number, r: number, crystalColor: number, eyeY = 0.64): void {
    const k = H / COLOSSUS.height;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    const crystalMat = new THREE.MeshBasicMaterial({ color: crystalColor });
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xff8a2f, transparent: true, opacity: 0.35, depthWrite: false });
    this.ownedMaterials.push(eyeMat, crystalMat, haloMat);
    const eyeGeo = new THREE.SphereGeometry(0.32 * k, 10, 8).scale(1, 0.6, 0.5);
    const crystalGeo = new THREE.OctahedronGeometry(0.55 * Math.max(0.6, k), 0).scale(1, 1.4, 1);
    const haloGeo = new THREE.SphereGeometry(1.1 * Math.max(0.6, k), 12, 8);
    this.extraGeo.push(eyeGeo, crystalGeo, haloGeo);
    for (const x of [-0.42, 0.42]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(x * 1.7 * k, H * eyeY, r * 1.08);
      this.root.add(eye);
    }
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.set(0, H * COLOSSUS.napeUp, -r * COLOSSUS.napeBack);
    const halo = new THREE.Mesh(haloGeo, haloMat);
    crystal.add(halo);
    this.root.add(crystal);
    this.nape = crystal;
  }

  play(anim: MonsterAnim): void {
    if (this.body) {
      if (anim === 'attack' && this.bodyAnim !== 'attack') {
        this.body.attack(this.mimic?.ranged ?? false);
        if (this.mimic) this.mimic.t = 0;
      }
      if (anim === 'die') this.body.setPose('fallen');
      this.bodyAnim = anim;
      return;
    }
    if (anim === 'charge') anim = 'move';
    if (anim === this.current) return;
    const next = this.actions.get(anim);
    if (!next) return;
    for (const [name, a] of this.actions) if (name !== anim && a.isRunning()) a.fadeOut(0.15);
    next.reset().fadeIn(0.15).play();
    this.current = anim;
  }

  /** Per-frame hook for extra parts (wing flaps, auras). */
  onUpdate: ((dt: number) => void) | null = null;

  update(dt: number): void {
    this.mixer?.update(dt);
    this.onUpdate?.(dt);
    if (this.body) {
      // Kẻ Sao Chép keeps swinging / shooting while it stays on the attack.
      if (this.mimic && this.bodyAnim === 'attack') {
        this.mimic.t += dt;
        if (this.mimic.t >= 1) {
          this.mimic.t = 0;
          this.body.attack(this.mimic.ranged);
        }
      }
      const speed = this.bodyAnim === 'charge' ? 8 : this.bodyAnim === 'move' ? this.bodySpeed : 0;
      this.body.animate(dt, speed, true);
    }
    if (this.halo) this.halo.rotation.z += dt * 0.8;
    if (this.nape) {
      this.time += dt;
      const pulse = 1 + Math.sin(this.time * 6) * 0.18;
      this.nape.scale.setScalar(pulse);
      this.nape.rotation.y += dt * 1.5;
      this.nape.visible = this.bodyAnim !== 'die';
    }
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    this.body?.dispose();
    this.fallbackGeo?.dispose();
    for (const g of this.extraGeo) g.dispose();
    for (const mt of this.ownedMaterials) mt.dispose();
    this.root.removeFromParent();
  }
}

export function monstersLoaded(): boolean {
  return library.size > 0;
}
