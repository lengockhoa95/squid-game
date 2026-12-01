import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { RARITIES, SLOT_CHARACTERS, SLOT_LOOKS, characterFor } from '@sp/shared';
import { fxTexture } from '../fx/Particles.ts';
import { SwingTrail } from '../fx/SwingTrail.ts';
import type { MaterialLibrary } from '../core/MaterialLibrary.ts';
import { PlayerModel } from './PlayerModel.ts';
import { ElementLook, type LookAnchors } from './ElementLook.ts';
import { FLIP_SECONDS, flipAngle, type CharacterBody, type Pose } from './CharacterBody.ts';

/**
 * Kenney "Mini Characters" (CC0, www.kenney.nl) — cute glTF characters with 32 animations.
 * Loaded once per page; every body is a SkeletonUtils clone sharing geometry/materials.
 * If loading fails the procedural PlayerModel is used instead.
 */

export const MINOTAUR_CHARACTER = 'character-zombie';
/** Cự Nhân (Thủ Thành boss): a Kenney character scaled up and turned to stone. */
export const COLOSSUS_CHARACTER = 'character-raider';
/** Đêm Titan: small and big titans (original look: plain Kenney figures with flushed skin and glowing eyes). */
export const TITAN_S_CHARACTER = 'character-male-d';
/** Giáp: the Kenney knight's armoured body, worn over the player's own (same rig), tinted per level. */
export const ARMOR_CHARACTER = 'character-knight';
export const TITAN_L_CHARACTER = 'character-male-g';
/** Weapon models (Kenney, same folder) held in Thủ Thành. */
export const WEAPON_MODELS = [
  'weapon-sword', 'weapon-spear', 'weapon-bow', 'weapon-shooter',
  // Other Kenney kits (CC0), each in its own folder with its own colormap.
  '../weapons/survival/tool-hammer-upgraded', '../weapons/dungeon/weapon-sword', '../weapons/dungeon/shield-round', '../weapons/dungeon/shield-rectangle',
  '../weapons/blaster/blaster-e', '../weapons/blaster/blaster-l', '../weapons/blaster/blaster-o',
  '../weapons/survival/tool-axe-upgraded', '../weapons/blaster/blaster-a', '../weapons/blaster/blaster-f',
  '../weapons/blaster/blaster-g', '../weapons/blaster/blaster-r',
  // Quaternius LowPoly Medieval Weapons (CC0), OBJ + colormap.
  'obj:Katana', 'obj:LongSword',
] as const;

/** OBJ blades: their colormap, which end of z the tip is at, and the blade length we scale them to. */
const OBJ_WEAPONS: Record<string, { tex: string; tip: 1 | -1; length: number }> = {
  'obj:Katana': { tex: 'KatanaTexture', tip: 1, length: 0.62 },
  'obj:LongSword': { tex: 'SwordTexture', tip: -1, length: 0.7 },
};

/** Load an OBJ blade, stood up along +y with the grip at the origin (like the Kenney weapons). */
async function loadObjWeapon(name: string): Promise<THREE.Group> {
  const info = OBJ_WEAPONS[name]!;
  const file = name.slice(4);
  const base = `${import.meta.env.BASE_URL ?? '/'}models/weapons/quaternius/`;
  const [obj, map] = await Promise.all([new OBJLoader().loadAsync(`${base}${file}.obj`), new THREE.TextureLoader().loadAsync(`${base}${info.tex}.png`)]);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  const mat = new THREE.MeshLambertMaterial({ map });
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = mat;
      mesh.castShadow = true;
    }
  });
  // Tip along +y.
  obj.rotation.x = info.tip === 1 ? -Math.PI / 2 : Math.PI / 2;
  const holder = new THREE.Group();
  holder.add(obj);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const len = box.max.y - box.min.y;
  const k = info.length / len;
  obj.scale.setScalar(k);
  obj.rotation.x = info.tip === 1 ? -Math.PI / 2 : Math.PI / 2;
  // Grip a little up from the pommel.
  obj.position.y = -(box.min.y * k) - info.length * 0.1;
  const scene = new THREE.Group();
  scene.add(holder);
  return scene;
}

const BASE = `${import.meta.env.BASE_URL ?? '/'}models/kenney/`;
/** Kenney characters are ~0.67 m tall; scale them to our character size. */
const SCALE = 1.7;
const CROSSFADE = 0.15;
/** Sitting on a mount: legs astride, hands forward ("drive" clip). */
const RIDE_CLIP: Clip = 'drive';
const ATTACK_SECONDS = 0.4;
/** Pivot height for somersaults (about the middle of the body). */
const FLIP_PIVOT = 0.55;

/** Element tattoo placement on the Kenney rig (bone-local units, before SCALE). */
const KENNEY_ANCHORS: LookAnchors = { emblem: [0, 0.11, 0.14], bandY: -0.06, orbitY: 0.58, auraY: 0.02, unit: 0.6 };

const library = new Map<string, GLTF>();
const loading = new Map<string, Promise<void>>();

/** Load the given characters (default: one per slot + the minotaur). Resolves false if any failed. */
export async function preloadCharacters(names: readonly string[] = [...SLOT_CHARACTERS, MINOTAUR_CHARACTER, COLOSSUS_CHARACTER, TITAN_S_CHARACTER, TITAN_L_CHARACTER, ARMOR_CHARACTER, ...WEAPON_MODELS]): Promise<boolean> {
  const loader = new GLTFLoader();
  const jobs = names.map((name) => {
    if (library.has(name)) return Promise.resolve();
    let job = loading.get(name);
    if (!job) {
      job = name.startsWith('obj:')
        ? loadObjWeapon(name).then((scene) => {
          library.set(name, { scene } as unknown as GLTF);
        })
        : loader.loadAsync(`${BASE}${name}.glb`).then((gltf) => {
        gltf.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        library.set(name, gltf);
      });
      loading.set(name, job);
    }
    return job;
  });
  const results = await Promise.allSettled(jobs);
  return results.every((r) => r.status === 'fulfilled');
}

export function characterLoaded(name: string): boolean {
  return library.has(name);
}

/** Portrait image of a character (lobby picker / cards). */
export function characterPreview(id: string): string {
  return `${BASE}previews/${id}.png`;
}

/** Body for a player: their picked Kenney character (or the slot default) if loaded, else the procedural fallback. */
export function createCharacterBody(materials: MaterialLibrary, slot: number, picked = ''): CharacterBody {
  const name = characterFor(picked, slot);
  const gltf = library.get(name);
  if (gltf) return new KenneyBody(gltf, materials);
  const look = SLOT_LOOKS[slot] ?? SLOT_LOOKS[0]!;
  return new PlayerModel(materials, look.color, look.accessory);
}

/** A specific Kenney character (or null if it is not loaded). */
export function createNamedBody(materials: MaterialLibrary, name: string): CharacterBody | null {
  const gltf = library.get(name);
  return gltf ? new KenneyBody(gltf, materials) : null;
}

type Clip = 'idle' | 'walk' | 'sprint' | 'jump' | 'die' | 'emote-yes' | 'attack-melee-right' | 'holding-right-shoot' | 'sit' | 'drive'
  | 'attack-melee-left' | 'holding-left-shoot';

/** A clone of a loaded weapon model (null if not loaded). */
export function createWeaponModel(model: string): THREE.Object3D | null {
  if (model.startsWith('proc:')) return proceduralWeapon(model);
  if (model.startsWith('tint:')) return tintedWeapon(model);
  const gltf = library.get(model);
  return gltf ? gltf.scene.clone(true) : null;
}

const procCache = new Map<string, THREE.Material>();
const procMat = (key: string, make: () => THREE.Material): THREE.Material => {
  let m = procCache.get(key);
  if (!m) {
    m = make();
    procCache.set(key, m);
  }
  return m;
};
const procBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

/**
 * A blocky fist (palm, four curled fingers, thumb, wrist cuff) — no glove model exists in the
 * free packs. `armored`: steel plates and a glowing orb (Găng Nguyên Tố); else wrapped cloth (Bát Môn).
 */
function fistModel(armored: boolean): THREE.Group {
  const g = new THREE.Group();
  const skin = armored
    ? procMat('fist-steel', () => new THREE.MeshLambertMaterial({ color: 0x8a90a0, emissive: 0x101418 }))
    : procMat('fist-wrap', () => new THREE.MeshLambertMaterial({ color: 0xf0e6d0 }));
  const trim = armored
    ? procMat('fist-gold', () => new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0x553300 }))
    : procMat('fist-band', () => new THREE.MeshLambertMaterial({ color: 0xc0392b }));
  g.add(procBox(0.15, 0.13, 0.1, skin, 0, 0.1, 0)); // palm
  for (let k = 0; k < 4; k++) g.add(procBox(0.034, 0.05, 0.07, skin, -0.055 + k * 0.037, 0.18, 0.04)); // curled fingers
  g.add(procBox(0.045, 0.05, 0.08, skin, 0.085, 0.11, 0.04)); // thumb
  g.add(procBox(0.16, 0.05, 0.11, trim, 0, 0.02, 0)); // wrist cuff
  if (armored) {
    g.add(procBox(0.16, 0.025, 0.11, trim, 0, 0.215, 0.02)); // knuckle plate
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 1), procMat('fist-orb', () => new THREE.MeshBasicMaterial({ color: 0xe8f0ff })));
    orb.position.set(0, 0.1, -0.065);
    orb.name = 'orb';
    g.add(orb);
  } else {
    for (let k = 0; k < 3; k++) g.add(procBox(0.155, 0.012, 0.105, trim, 0, 0.06 + k * 0.035, 0)); // wraps
  }
  return g;
}

/** "tint:ff5a1f:weapon-bow" → that model recoloured (boss weapons reuse the Kenney / OBJ models). */
function tintedWeapon(model: string): THREE.Object3D | null {
  const [, hex, ...rest] = model.split(':');
  const base = createWeaponModel(rest.join(':'));
  if (!base) return null;
  const color = new THREE.Color(Number.parseInt(hex ?? 'ffffff', 16));
  base.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const tint = (mt: THREE.Material): THREE.Material =>
      procMat(`tint-${hex}-${mt.uuid}`, () => {
        const c = mt.clone() as THREE.MeshStandardMaterial;
        if (c.color) c.color.lerp(color, 0.65);
        if (c.emissive) c.emissive.copy(color).multiplyScalar(0.35);
        return c;
      });
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
  });
  return base;
}

/** Where a weapon model is held: tinted models sit like their base model. */
export function gripKey(model: string): string {
  return model.startsWith('tint:') ? model.split(':').slice(2).join(':') : model;
}

/** Weapons built from simple shapes (no model file). */
function proceduralWeapon(model: string): THREE.Object3D | null {
  switch (model) {
    case 'proc:stonefist': {
      // Găng Cự Nhân: a big fist of stone with a glowing yellow core.
      const g = fistModel(false);
      const stone = procMat('stonefist', () => new THREE.MeshLambertMaterial({ color: 0x8a8478, emissive: 0x1a1810 }));
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = stone;
      });
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), procMat('stonefist-core', () => new THREE.MeshBasicMaterial({ color: 0xffe14a })));
      core.position.set(0, 0.11, -0.06);
      g.add(core);
      g.scale.setScalar(1.35);
      return g;
    }
    case 'proc:claw': {
      // Vuốt Lang Vương: a fist with three silver claws.
      const g = fistModel(false);
      const fur = procMat('claw-fur', () => new THREE.MeshLambertMaterial({ color: 0x9aa6c0, emissive: 0x101420 }));
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = fur;
      });
      const steel = procMat('claw-steel', () => new THREE.MeshLambertMaterial({ color: 0xe8eeff, emissive: 0x404858 }));
      for (let k = 0; k < 3; k++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.2, 4), steel);
        blade.position.set(-0.04 + k * 0.04, 0.3, 0.05);
        g.add(blade);
      }
      return g;
    }
    case 'proc:mace': {
      // Chùy Gai: a wooden haft and an iron ball covered in spikes.
      const g = new THREE.Group();
      const wood = procMat('mace-wood', () => new THREE.MeshLambertMaterial({ color: 0x6a4a2a }));
      const iron = procMat('mace-iron', () => new THREE.MeshLambertMaterial({ color: 0x5a5e66, emissive: 0x101214 }));
      g.add(procBox(0.05, 0.5, 0.05, wood, 0, 0.25, 0));
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), iron);
      ball.position.y = 0.56;
      g.add(ball);
      const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]];
      for (const [x, y, z] of dirs) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), iron);
        spike.position.set(x! * 0.14, 0.56 + y! * 0.14, z! * 0.14);
        spike.lookAt(new THREE.Vector3(x! * 2, 0.56 + y! * 2, z! * 2));
        spike.rotateX(Math.PI / 2);
        g.add(spike);
      }
      return g;
    }
    case 'proc:darkstaff': {
      // Trượng Hắc Ám: a black staff with a violet orb in a claw.
      const g = new THREE.Group();
      const wood = procMat('dark-wood', () => new THREE.MeshLambertMaterial({ color: 0x2a2030, emissive: 0x0a0610 }));
      g.add(procBox(0.04, 0.8, 0.04, wood, 0, 0.4, 0));
      for (let k = 0; k < 3; k++) {
        const prong = procBox(0.02, 0.12, 0.02, wood, Math.cos((k / 3) * Math.PI * 2) * 0.05, 0.84, Math.sin((k / 3) * Math.PI * 2) * 0.05);
        g.add(prong);
      }
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), procMat('dark-orb', () => new THREE.MeshBasicMaterial({ color: 0xb07dff })));
      orb.position.y = 0.88;
      orb.name = 'orb';
      g.add(orb);
      return g;
    }
    case 'proc:gauntlet':
      return fistModel(true);
    case 'proc:fist':
      return fistModel(false);
    case 'proc:flysword':
      return new THREE.Group(); // empty hand: the swords fan out behind the back
    case 'proc:seal': {
      // Phiên Thiên Ấn: a small stone seal with a knob.
      const g = new THREE.Group();
      const stone = procMat('seal-stone', () => new THREE.MeshLambertMaterial({ color: 0x9a8f7a, emissive: 0x1a1408 }));
      const jade = procMat('seal-jade', () => new THREE.MeshLambertMaterial({ color: 0x3fbf7f, emissive: 0x0a3a20 }));
      g.add(procBox(0.2, 0.14, 0.2, stone, 0, 0.12, 0));
      g.add(procBox(0.09, 0.08, 0.09, jade, 0, 0.23, 0));
      return g;
    }
    case 'proc:shuriken': {
      const g = new THREE.Group();
      const steel = procMat('shuri', () => new THREE.MeshLambertMaterial({ color: 0x9aa0b0, emissive: 0x101010, side: THREE.DoubleSide }));
      for (let k = 0; k < 4; k++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 4), steel);
        const a = (k / 4) * Math.PI * 2;
        blade.position.set(Math.cos(a) * 0.07, 0.1 + Math.sin(a) * 0.07, 0);
        blade.rotation.z = a - Math.PI / 2;
        g.add(blade);
      }
      g.add(procBox(0.05, 0.05, 0.02, steel, 0, 0.1, 0));
      return g;
    }
  }
  return null;
}

/** Boss weapons: their own colours win over the rarity glow. */
const OWN_LOOK = /^(tint:|proc:(stonefist|mace|claw|darkstaff)$)/;

/** Giáp colours by level (Da, Sắt, Vàng). */
const ARMOR_COLORS = [0xc08a5a, 0xf0f2ff, 0xffd84a];

/** How each weapon sits in the hand: tilt around x, size, and the model-space height of the grip. */
const WEAPON_GRIP: Record<string, { rotX: number; scale: number; gripY: number; rotY?: number }> = {
  'weapon-sword': { rotX: 0.35, scale: 1.7, gripY: 0 },
  'obj:Katana': { rotX: 0.35, scale: 1.6, gripY: 0 },
  'obj:LongSword': { rotX: 0.35, scale: 1.7, gripY: 0 },
  'proc:gauntlet': { rotX: 0, scale: 1.45, gripY: 0.08 },
  'proc:fist': { rotX: 0, scale: 1.45, gripY: 0.08 },
  'proc:flysword': { rotX: 0, scale: 1, gripY: 0 },
  'proc:seal': { rotX: 0, scale: 1.2, gripY: 0.05 },
  'proc:shuriken': { rotX: 0, scale: 1.8, gripY: 0.1 },
  'proc:stonefist': { rotX: 0, scale: 1.45, gripY: 0.08 },
  'proc:claw': { rotX: 0, scale: 1.45, gripY: 0.08 },
  'proc:mace': { rotX: 0.35, scale: 1.5, gripY: 0.05 },
  'proc:darkstaff': { rotX: 0.1, scale: 1.4, gripY: 0.3 },
  'weapon-spear': { rotX: Math.PI / 2 - 0.2, scale: 2, gripY: 0.25 },
  'weapon-bow': { rotX: 0, scale: 1.5, gripY: 0.24 },
  'weapon-shooter': { rotX: 0, scale: 1.6, gripY: 0.02 },
  '../weapons/survival/tool-hammer-upgraded': { rotX: 0.35, scale: 3.4, gripY: 0.01 },
  '../weapons/dungeon/weapon-sword': { rotX: 0.4, scale: 1.3, gripY: 0.03 },
  // Blasters lie along +z with the grip near the origin.
  '../weapons/blaster/blaster-e': { rotX: 0, scale: 0.75, gripY: 0, rotY: Math.PI },
  '../weapons/blaster/blaster-l': { rotX: 0, scale: 0.95, gripY: 0, rotY: Math.PI },
  '../weapons/blaster/blaster-o': { rotX: 0, scale: 1, gripY: 0, rotY: Math.PI },
  '../weapons/survival/tool-axe-upgraded': { rotX: 0.35, scale: 2.6, gripY: 0.01 },
  '../weapons/blaster/blaster-a': { rotX: 0, scale: 0.9, gripY: 0, rotY: Math.PI },
  '../weapons/blaster/blaster-f': { rotX: 0, scale: 0.75, gripY: 0, rotY: Math.PI },
  '../weapons/blaster/blaster-g': { rotX: 0, scale: 0.95, gripY: 0, rotY: Math.PI },
  '../weapons/blaster/blaster-r': { rotX: 0, scale: 0.9, gripY: 0, rotY: Math.PI },
};

const AXIS_X = new THREE.Vector3(1, 0, 0);
/** Ninja run pose: torso lean (rad) and the arms' local rotation (swept back, slightly out). */
const NINJA = { lean: 0.55, armL: new THREE.Euler(0, 1.3, -0.45), armR: new THREE.Euler(0, -1.3, 0.45) };

class KenneyBody implements CharacterBody {
  readonly group = new THREE.Group();
  readonly head: THREE.Object3D;
  readonly tagHeight = 1.55;
  private readonly inner: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Clip, THREE.AnimationAction>();
  private readonly materials: MaterialLibrary;
  private readonly torso: THREE.Object3D;
  private readonly armL: THREE.Object3D;
  private readonly armR: THREE.Object3D;
  private look: ElementLook | null = null;
  private current: Clip | null = null;
  /** Ninja run: wanted, and how far into the pose (0–1, eased). */
  private ninja = false;
  private ninjaK = 0;
  private readonly qTmp = new THREE.Quaternion();
  private pose: Pose = 'normal';
  private disposed = false;
  private readonly spin = new THREE.Group();
  private flipT = -1;
  private attackT = -1;
  private attackClip: Clip = 'attack-melee-right';
  private weapon: THREE.Object3D | null = null;
  private readonly weaponMats: THREE.Material[] = [];
  private weaponGlow: THREE.Sprite | null = null;
  private weaponTop = 0.3;
  private trail: SwingTrail | null = null;
  /** Thần Thoại and up: a second copy of the weapon in the left hand (attacks alternate hands). */
  private weaponL: THREE.Object3D | null = null;
  private leftNext = false;
  private twinT = 0;
  private weaponScale = 1;
  /** Giáp (helmet + chest plate) and Khiên (in the free hand, else on the back). */
  private gear = { armor: 0, guard: '' };
  private gearParts: THREE.Object3D[] = [];
  private readonly gearMats: THREE.Material[] = [];
  /** Phi Kiếm: swords fanned behind the back (hidden while one is flying). */
  private fan: THREE.Object3D[] = [];
  /** Vua Vũ Khí: floating copies (index 0 = left, 1 = right), their lunge timers, their material. */
  private copies: THREE.Object3D[] = [];
  private copyLunge = [0, 0];
  private copyKey = '';
  private copyMat: THREE.MeshLambertMaterial | null = null;
  private fanAway: number[] = [];
  private readonly tmpBase = new THREE.Vector3();
  private readonly tmpTip = new THREE.Vector3();
  /** Right arm held forward (first frame of the "holding-right" clip): used while carrying a weapon. */
  private readonly armHold = new THREE.Quaternion();
  private readonly armHoldL = new THREE.Quaternion();
  private weaponName = '';

  constructor(gltf: GLTF, materials: MaterialLibrary) {
    this.materials = materials;
    this.inner = SkeletonUtils.clone(gltf.scene);
    this.inner.scale.setScalar(SCALE);
    // group → spin (pivot mid-body, for flips) → inner (feet back at the group origin)
    this.spin.position.y = FLIP_PIVOT;
    this.inner.position.y = -FLIP_PIVOT;
    this.spin.add(this.inner);
    this.group.add(this.spin);
    this.head = this.inner.getObjectByName('head') ?? this.inner;
    this.torso = this.inner.getObjectByName('torso') ?? this.inner;
    this.armL = this.inner.getObjectByName('arm-left') ?? this.torso;
    this.armR = this.inner.getObjectByName('arm-right') ?? this.torso;
    this.mixer = new THREE.AnimationMixer(this.inner);
    const holdArm = gltf.animations.find((a) => a.name === 'holding-right')?.tracks.find((tr) => tr.name === `${this.armR.name}.quaternion`);
    if (holdArm && holdArm.values.length >= 4) this.armHold.fromArray(holdArm.values as unknown as number[], 0);
    const holdArmL = gltf.animations.find((a) => a.name === 'holding-left')?.tracks.find((tr) => tr.name === `${this.armL.name}.quaternion`);
    if (holdArmL && holdArmL.values.length >= 4) this.armHoldL.fromArray(holdArmL.values as unknown as number[], 0);
    for (const name of ['idle', 'walk', 'sprint', 'jump', 'die', 'emote-yes', 'attack-melee-right', 'holding-right-shoot', 'sit', 'drive', 'attack-melee-left', 'holding-left-shoot'] as const) {
      const clip = gltf.animations.find((a) => a.name === name);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (name === 'jump' || name === 'die' || name === 'attack-melee-right' || name === 'holding-right-shoot') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    this.play('idle');
    this.mixer.update(Math.random()); // desync idle loops between characters
  }

  animate(dt: number, horizontalSpeed: number, grounded: boolean): void {
    let clip: Clip;
    if (this.pose === 'fallen') clip = 'die';
    else if (this.pose === 'cheer') clip = 'emote-yes';
    else if (this.attackT >= 0) clip = this.attackClip;
    else if (this.pose === 'ride') clip = RIDE_CLIP;
    else if (!grounded) clip = 'jump';
    else if (horizontalSpeed > 4.8) clip = 'sprint';
    else if (horizontalSpeed > 0.4) clip = 'walk';
    else clip = 'idle';
    this.play(clip);
    const walk = this.actions.get('walk');
    if (walk && clip === 'walk') walk.timeScale = Math.max(0.6, horizontalSpeed / 3);
    this.mixer.update(dt);
    // Carrying a weapon: the right arm stays raised forward (except while swinging / shooting).
    if (this.weapon && this.attackT < 0 && (this.pose === 'normal' || this.pose === 'ride')) this.armR.quaternion.copy(this.armHold);
    // The left hand too while dual-wielding (except while that hand swings).
    if (this.weaponL && (this.attackT < 0 || !this.attackClip.includes('left')) && (this.pose === 'normal' || this.pose === 'ride')) this.armL.quaternion.copy(this.armHoldL);
    // Ninja run: lean forward, arms swept straight back (eases in and out).
    const running = this.ninja && this.attackT < 0 && this.pose === 'normal' && grounded && horizontalSpeed > 0.4;
    this.ninjaK += ((running ? 1 : 0) - this.ninjaK) * Math.min(1, dt * 10);
    if (this.ninjaK > 0.01) {
      const k = this.ninjaK;
      this.torso.quaternion.multiply(this.qTmp.setFromAxisAngle(AXIS_X, NINJA.lean * k));
      this.armL.quaternion.slerp(this.qTmp.setFromEuler(NINJA.armL), k);
      this.armR.quaternion.slerp(this.qTmp.setFromEuler(NINJA.armR), k);
    }
    this.look?.update(dt);
    if (this.weaponGlow) this.weaponGlow.material.rotation += dt * 2;
    this.twinT += dt;
    // Vua Vũ Khí: the copies bob beside you and lunge forward when they strike.
    for (let i = 0; i < this.copies.length; i++) {
      const c = this.copies[i]!;
      this.copyLunge[i] = Math.max(0, this.copyLunge[i]! - dt);
      const lunge = Math.sin((this.copyLunge[i]! / 0.3) * Math.PI);
      c.position.y = 1.05 + Math.sin(this.twinT * 2.2 + i * 1.7) * 0.07;
      c.position.z = -0.1 + lunge * 0.7;
    }
    // Phi Kiếm: flown swords come back; the fan sways a little.
    for (let i = 0; i < this.fan.length; i++) {
      if (this.fanAway[i]! > 0) {
        this.fanAway[i]! -= dt;
        if (this.fanAway[i]! <= 0) this.fan[i]!.visible = true;
      }
      this.fan[i]!.position.y = Math.sin(this.twinT * 2 + i) * 0.015;
    }

    if (this.trail && this.weapon) {
      // The trail lives in world space (added to the scene root on first use).
      if (!this.trail.mesh.parent) {
        let top: THREE.Object3D = this.group;
        while (top.parent) top = top.parent;
        if (top !== this.group) top.add(this.trail.mesh);
      }
      if (this.attackT >= 0) {
        this.weapon.updateWorldMatrix(true, false);
        this.tmpBase.set(0, this.weaponTop * 0.25, 0);
        this.tmpTip.set(0, this.weaponTop * 1.1, 0);
        this.weapon.localToWorld(this.tmpBase);
        this.weapon.localToWorld(this.tmpTip);
        this.trail.push(this.tmpBase, this.tmpTip);
      } else this.trail.update(dt);
    }
    if (this.attackT >= 0) {
      this.attackT += dt;
      if (this.attackT >= ATTACK_SECONDS) this.attackT = -1;
    }
    if (this.flipT >= 0) {
      this.flipT += dt;
      this.spin.rotation.x = flipAngle(this.flipT);
      if (this.flipT >= FLIP_SECONDS) this.flipT = -1;
    }
  }

  flip(): void {
    this.flipT = 0;
  }

  setWeapon(model: string, tier = 0): void {
    const key = `${model}|${tier}`;
    if (key === this.weaponName) return;
    this.weapon?.removeFromParent();
    for (const m of this.weaponMats) m.dispose();
    this.weaponMats.length = 0;
    this.weaponGlow?.material.dispose();
    this.weaponGlow = null;
    this.trail?.dispose();
    this.trail = null;
    this.clearMythic();
    this.weapon = model ? createWeaponModel(model) : null;
    // Not loaded yet: keep trying on the next state update.
    this.weaponName = model && !this.weapon ? '' : key;
    if (!this.weapon) return;
    this.weaponTop = new THREE.Box3().setFromObject(this.weapon).max.y;
    this.glowWeapon(this.weapon, tier, OWN_LOOK.test(model));
    // In the right fist. Kenney weapons stand up along +y; each one
    // gets its own grip: sword raised forward, spear level, bow upright, gun barrel forward.
    const g = WEAPON_GRIP[gripKey(model)] ?? WEAPON_GRIP['weapon-sword']!;
    // Oriented against the held-forward arm so the weapon points where the character faces.
    const q = this.armHold.clone().invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(g.rotX, g.rotY ?? 0, 0)));
    this.weapon.scale.setScalar(g.scale);
    this.weaponScale = g.scale;
    // Thần Thoại and up: a copy in the left hand too (fists always come in pairs).
    // Fists come in pairs (both hands), like every weapon from Thần Thoại.
    if ((tier >= 4 || model === 'proc:fist' || model === 'proc:stonefist' || model === 'proc:claw') && model !== 'proc:flysword') this.addLeft(model, g, tier);
    if (model === 'proc:flysword') this.addFan(tier);
    if (this.gear.guard) this.buildGear(); // the shield moves to the back if both hands are full
    this.weapon.quaternion.copy(q);
    // Kenney arms rest straight out sideways (T-pose, arm-local −x); the fist is ~0.25 from the
    // shoulder. Move the grip point (model-space y) onto the fist.
    this.weapon.position.set(-0.25, 0, 0).sub(new THREE.Vector3(0, g.gripY * g.scale, 0).applyQuaternion(q));
    this.armR.add(this.weapon);
  }

  /** Rarity glow: emissive tint + a soft halo; Truyền thuyết also leaves a golden swing trail. */
  private glowWeapon(weapon: THREE.Object3D, tier: number, own = false): void {
    if (tier <= 0) return;
    const color = new THREE.Color(RARITIES[Math.min(tier, RARITIES.length - 1)]!.color);
    // Boss weapons keep their own colours: only a faint rarity glow on top.
    const strength = ([0, 0.3, 0.5, 0.85, 0.7, 0.75][tier] ?? 0.75) * (own ? 0.2 : 1);
    weapon.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
        const c = mt.clone() as THREE.MeshStandardMaterial;
        if (c.emissive) {
          if (own) c.emissive.lerp(color, strength);
          else c.emissive.copy(color).multiplyScalar(strength);
        }
        this.weaponMats.push(c);
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
    });
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture('light_01'), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 + tier * 0.15 }));
    halo.scale.setScalar(0.25 + tier * 0.12);
    halo.position.y = this.weaponTop * 0.6;
    weapon.add(halo);
    this.weaponGlow = halo;
    if (tier >= 3) this.trail = new SwingTrail(tier >= 5 ? 0x7cf7ff : tier >= 4 ? 0xff3b4f : 0xffd23f);
  }

  /** Giáp / Khiên: rebuild the pieces (also after a weapon change: the free hand may change). */
  setGear(armor: number, guard: string): void {
    if (armor === this.gear.armor && guard === this.gear.guard && this.gearParts.length > 0 === (armor > 0 || guard !== '')) return;
    this.gear = { armor, guard };
    this.buildGear();
  }

  private buildGear(): void {
    for (const o of this.gearParts) o.removeFromParent();
    this.gearParts = [];
    for (const m of this.gearMats) m.dispose();
    this.gearMats.length = 0;
    const { armor, guard } = this.gear;
    // Giáp: the knight's armoured body replaces the player's body (the head and face stay theirs).
    const own = this.inner.getObjectByName('body-mesh') as THREE.SkinnedMesh | undefined;
    if (own) own.visible = true;
    const knight = library.get(ARMOR_CHARACTER)?.scene.getObjectByName('body-mesh') as THREE.SkinnedMesh | undefined;
    if (armor > 0 && own?.isSkinnedMesh && knight?.isSkinnedMesh) {
      const base = (Array.isArray(knight.material) ? knight.material[0]! : knight.material) as THREE.MeshStandardMaterial;
      const mat = base.clone();
      mat.color.setHex(ARMOR_COLORS[Math.min(3, armor) - 1]!);
      if (armor >= 3 && mat.emissive) mat.emissive.setHex(0x2a1c00);
      this.gearMats.push(mat);
      const suit = new THREE.SkinnedMesh(knight.geometry, mat);
      suit.name = 'armor-suit';
      suit.castShadow = true;
      suit.bind(own.skeleton, own.bindMatrix);
      own.parent?.add(suit);
      own.visible = false;
      this.gearParts.push(suit);
    }
    if (guard !== '') {
      // Boss shields reuse the two Kenney shields, recoloured (Cự Nhân: stone; Hắc Ám: violet).
      const round = guard === 'R' || guard === 'D';
      const base = round ? '../weapons/dungeon/shield-round' : '../weapons/dungeon/shield-rectangle';
      const sh = createWeaponModel(guard === 'C' ? `tint:9a9488:${base}` : guard === 'D' ? `tint:7a3aff:${base}` : base);
      if (sh) {
        const holder = new THREE.Group();
        holder.add(sh);
        if (!this.weaponL) {
          // In the free left hand, held up in front.
          // In front on the left side (the free hand's side), facing forward.
          sh.scale.setScalar(round ? 1.4 : 1.3);
          holder.position.set(0.34, !round ? -0.02 : 0.1, 0.3);
          holder.rotation.y = 0.35;
          this.torso.add(holder);
        } else {
          // Both hands busy: slung on the back.
          sh.scale.setScalar(round ? 1.3 : 1.2);
          sh.rotation.y = Math.PI;
          holder.position.set(0, 0.05, -0.24);
          this.torso.add(holder);
        }
        this.gearParts.push(holder);
      }
    }
  }

  /** Phi Kiếm: 3 + tier swords spread like a fan behind the back, points up and out. */
  private addFan(tier: number): void {
    const n = Math.min(8, 3 + tier);
    const color = new THREE.Color(RARITIES[Math.min(tier, RARITIES.length - 1)]!.color);
    const holder = new THREE.Group();
    holder.name = 'fan';
    holder.position.set(0, 0.12, -0.33); // a little gap behind the back
    for (let i = 0; i < n; i++) {
      const sw = createWeaponModel('obj:LongSword') ?? createWeaponModel('weapon-sword');
      if (!sw) continue;
      sw.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
          const c = mt.clone() as THREE.MeshStandardMaterial;
          if (c.emissive) c.emissive.copy(color).multiplyScalar(0.12 + tier * 0.05);
          this.weaponMats.push(c);
          return c;
        });
        mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
      });
      const half = 0.55 + 0.1 * n;
      const a = n === 1 ? 0 : -half + (2 * half * i) / (n - 1);
      const pivot = new THREE.Group();
      pivot.rotation.set(0, 0, a); // upright, spread sideways
      // Long, slim flying swords (stretched along the blade) with a soft glow.
      sw.scale.setScalar(1.05);
      sw.position.y = 0.12;
      pivot.add(sw);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture('light_01'), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.45 }));
      glow.scale.set(0.25, 0.9, 1);
      glow.position.y = 0.42;
      pivot.add(glow);
      holder.add(pivot);
      this.fan.push(pivot);
      this.fanAway.push(0);
    }
    this.torso.add(holder);
  }

  /** Phi Kiếm: sword `i` leaves the fan for a moment (it is flying). */
  fanFire(i: number): void {
    const k = this.fan.length > 0 ? i % this.fan.length : -1;
    if (k < 0) return;
    this.fan[k]!.visible = false;
    this.fanAway[k] = 0.6;
  }

  /** Thần Thoại and up: the same weapon in the left hand, glowing like the right one. */
  private addLeft(model: string, g: { rotX: number; rotY?: number; gripY: number; scale: number }, tier: number): void {
    const left = createWeaponModel(model);
    if (!left) return;
    const color = new THREE.Color(RARITIES[Math.min(tier, RARITIES.length - 1)]!.color);
    left.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
        const c = mt.clone() as THREE.MeshStandardMaterial;
        if (c.emissive) {
          const strength = [0, 0.3, 0.5, 0.85, 0.7, 0.75][tier] ?? 0.75;
          if (OWN_LOOK.test(model)) c.emissive.lerp(color, strength * 0.2);
          else c.emissive.copy(color).multiplyScalar(strength);
        }
        this.weaponMats.push(c);
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
    });
    const q = this.armHoldL.clone().invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(g.rotX, -(g.rotY ?? 0), 0)));
    left.scale.setScalar(g.scale);
    left.quaternion.copy(q);
    // The left arm rests out along +x; its fist is ~0.25 out.
    left.position.set(0.25, 0, 0).sub(new THREE.Vector3(0, g.gripY * g.scale, 0).applyQuaternion(q));
    this.armL.add(left);
    this.weaponL = left;
  }

  private clearMythic(): void {
    this.weaponL?.removeFromParent();
    this.weaponL = null;
    this.leftNext = false;
    this.torso.getObjectByName('fan')?.removeFromParent();
    this.fan = [];
    this.fanAway = [];
  }

  attack(ranged: boolean): void {
    // Dual-wielding: right, left, right…
    const left = this.weaponL !== null && this.leftNext;
    this.leftNext = this.weaponL !== null && !this.leftNext;
    this.attackClip = ranged ? (left ? 'holding-left-shoot' : 'holding-right-shoot') : left ? 'attack-melee-left' : 'attack-melee-right';
    this.attackT = 0;
    this.current = null; // restart the clip even if it is already playing
  }

  setPose(pose: Pose): void {
    this.pose = pose;
  }

  setNinja(on: boolean): void {
    this.ninja = on;
  }

  setCopies(n: number, model: string, tier: number): void {
    const key = n > 0 ? `${n}|${model}|${tier}` : '';
    if (key === this.copyKey) return;
    for (const c of this.copies) c.removeFromParent();
    this.copies = [];
    this.copyMat?.dispose();
    this.copyMat = null;
    this.copyKey = key;
    if (n <= 0) return;
    const color = new THREE.Color(RARITIES[Math.min(tier, RARITIES.length - 1)]!.color);
    // Half see-through, glowing in the weapon's rarity colour (a copy, not the real thing).
    this.copyMat = new THREE.MeshLambertMaterial({ color: 0xfff4d0, emissive: color, emissiveIntensity: 0.7, transparent: true, opacity: 0.78, depthWrite: false });
    const g = WEAPON_GRIP[gripKey(model)] ?? WEAPON_GRIP['weapon-sword']!;
    for (let i = 0; i < Math.min(2, n); i++) {
      const w = createWeaponModel(model || 'proc:fist');
      if (!w) {
        this.copyKey = ''; // not loaded yet: try again on the next update
        return;
      }
      w.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = this.copyMat!;
      });
      const holder = new THREE.Group();
      holder.add(w);
      // Kenney characters face +z, so their left is +x.
      holder.position.set(i === 0 ? 0.75 : -0.75, 1.05, -0.1);
      w.rotation.set(g.rotX * 0.6 + 0.3, g.rotY ?? 0, i === 0 ? -0.15 : 0.15);
      w.scale.multiplyScalar(g.scale * 1.35);
      this.group.add(holder);
      this.copies.push(holder);
    }
    this.copyLunge = [0, 0];
  }

  copyFire(side: number): void {
    const i = side < 0 ? 0 : 1;
    if (this.copies[i]) this.copyLunge[i] = 0.3;
  }

  setElement(element: string): void {
    if (!element && !this.look) return;
    this.ensureLook().set(element);
  }

  setAura(css: string): void {
    if (!css && !this.look) return;
    this.ensureLook().setAura(css ? Number.parseInt(css.slice(1), 16) : -1, this.inner);
  }

  dispose(): void {
    this.copyMat?.dispose();
    this.clearMythic();
    for (const m of this.gearMats) m.dispose();
    if (this.disposed) return;
    this.disposed = true;
    this.look?.dispose();
    this.trail?.dispose();
    for (const m of this.weaponMats) m.dispose();
    this.weaponGlow?.material.dispose();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.inner);
    this.group.removeFromParent();
    // Geometry and materials are shared with the loaded glTF: not disposed here.
  }

  private ensureLook(): ElementLook {
    this.look ??= new ElementLook(this.materials, { torso: this.torso, armL: this.armL, armR: this.armR }, KENNEY_ANCHORS);
    return this.look;
  }

  private play(clip: Clip): void {
    if (clip === this.current) return;
    const next = this.actions.get(clip);
    if (!next) return;
    for (const [name, a] of this.actions) {
      if (name === clip) continue;
      // One-shot clips (die, jump…) finish clamped on their last frame — not "running", but still
      // weighted in: stop them, or the character stays lying down after being revived.
      if (a.isRunning()) a.fadeOut(CROSSFADE);
      else if (a.getEffectiveWeight() > 0) a.stop();
    }
    next.reset().setEffectiveWeight(1).fadeIn(CROSSFADE).play();
    this.current = clip;
  }
}
