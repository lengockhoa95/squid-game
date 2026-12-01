import * as THREE from 'three';
import { MOUNT_LEVEL, MOUNTS, type MountId } from '@sp/shared';
import type { MonsterModel } from './monsters.ts';

/** Colour shift per mount and level (index 0 = level 1): [colour, amount, glow, glow amount]. */
const LOOK: Record<MountId, ReadonlyArray<readonly [number, number, number, number] | null>> = {
  WOLF: [null, [0x5a5a6a, 0.35, 0, 0], [0xe8f6ff, 0.7, 0x4fc8ff, 0.25]],
  HORSE: [null, [0x3a2a20, 0.3, 0, 0], [0xfff4dc, 0.75, 0xffc23f, 0.12]],
  BULL: [[0x7a3a16, 1, 0, 0], [0x4a2410, 1, 0, 0], [0x2a120a, 1, 0xff4a10, 0.3]],
  EAGLE: [[0x8a5a30, 0.85, 0, 0], [0x4a3020, 0.92, 0, 0], [0xffc23f, 0.9, 0xff9a20, 0.25]],
  DRAGON: [null, [0x8a1a1a, 0.45, 0, 0], [0x2a6aff, 0.6, 0x3fa0ff, 0.35]],
  SWORD: [null, null, null],
};
/** Aura colour of a level-3 mount. */
const AURA: Record<MountId, number> = { WOLF: 0x7fdcff, HORSE: 0xffd23f, BULL: 0xff5a1a, EAGLE: 0xffc23f, DRAGON: 0x3fa0ff, SWORD: 0x9fd8ff };

/** Rider height on this mount at this level (bigger mounts at higher levels). */
export function mountSeat(kind: MountId, level: number): number {
  return MOUNTS[kind].seat * mountScale(level);
}
export function mountScale(level: number): number {
  return 1 + MOUNT_LEVEL.scale * (Math.max(1, level) - 1);
}

/**
 * Nâng cấp thú: each level looks different — level 2 wears steel armour, level 3 gold armour, a new
 * colour, a glowing aura and its own extras (snow wolf ice spikes, winged golden horse, lava bull).
 * The bull always has horns. Parts are placed from the model's measured size.
 */
export function dressMount(m: MonsterModel, kind: MountId, level: number): void {
  const lvl = Math.max(1, Math.min(3, level));
  const look = LOOK[kind][lvl - 1];
  if (look) m.recolor(look[0], look[1], look[2], look[3]);
  if (kind === 'BULL' || kind === 'EAGLE') {
    // Their own colour, not the model's painted one (a bull, not a spotted cow; no pink udder).
    m.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const mt of [mesh.material].flat() as THREE.MeshPhongMaterial[]) {
        mt.vertexColors = false;
        mt.needsUpdate = true;
      }
    });
  }
  const box = new THREE.Box3().setFromObject(m.model ?? m.root);
  const L = Math.max(0.5, box.max.z - box.min.z);
  const W = Math.max(0.3, box.max.x - box.min.x);
  const H = Math.max(0.5, box.max.y - box.min.y);
  const seat = MOUNTS[kind].seat;
  const cz = (box.max.z + box.min.z) / 2;
  const parts = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const mesh = (g: THREE.BufferGeometry, mt: THREE.Material) => {
    geos.push(g);
    return new THREE.Mesh(g, mt);
  };
  const mat = <M extends THREE.Material>(mt: M): M => {
    mats.push(mt);
    return mt;
  };
  const anims: Array<(dt: number, time: number) => void> = [];

  if (kind === 'BULL') {
    // Horns, curving out and forward from the head.
    const hornMat = mat(new THREE.MeshLambertMaterial({ color: lvl >= 3 ? 0x2a1a10 : 0xe8dcc0, emissive: lvl >= 3 ? 0xff5a1a : 0x000000, emissiveIntensity: lvl >= 3 ? 0.8 : 0 }));
    const hornGeo = new THREE.ConeGeometry(0.09 * H, 0.5 * H, 8);
    for (const sx of [-1, 1]) {
      const horn = mesh(hornGeo, hornMat);
      horn.position.set(sx * W * 0.32, H * 0.93, box.max.z - L * 0.16);
      horn.rotation.set(0.5, 0, -sx * 1.05);
      parts.add(horn);
    }
  }

  if (lvl >= 2 && kind !== 'DRAGON') {
    // Armour: a saddle blanket with side plates, steel (2) or gold (3).
    const metal = mat(lvl >= 3
      ? new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0x6a4200, emissiveIntensity: 0.6 })
      : new THREE.MeshLambertMaterial({ color: 0x9aa7ba, emissive: 0x101820 }));
    const cloth = mat(new THREE.MeshLambertMaterial({ color: lvl >= 3 ? 0x8a1a2a : 0x2a3a6a }));
    const flyer = kind === 'EAGLE';
    const len = flyer ? L * 0.35 : L * 0.42;
    const blanket = mesh(new THREE.BoxGeometry(flyer ? 0.7 : W * 0.95, 0.06, len), cloth);
    blanket.position.set(0, seat - 0.03, cz);
    parts.add(blanket);
    for (const sx of flyer ? [] : [-1, 1]) {
      const plate = mesh(new THREE.BoxGeometry(0.05, H * 0.28, len * 0.9), metal);
      plate.position.set(sx * W * 0.5, seat - H * 0.15, cz);
      parts.add(plate);
    }
    // A raised saddle back and front (pommel).
    for (const dz of [-1, 1]) {
      const rim = mesh(new THREE.BoxGeometry(W * 0.45, 0.14, 0.07), metal);
      rim.position.set(0, seat + 0.05, cz + dz * len * 0.42);
      parts.add(rim);
    }
  }

  if (lvl >= 3) {
    if (kind === 'WOLF') {
      // Sói Tuyết Thần: ice spikes along the back.
      const ice = mat(new THREE.MeshLambertMaterial({ color: 0xbff4ff, emissive: 0x2a9fd6, emissiveIntensity: 0.7, transparent: true, opacity: 0.9 }));
      const g = new THREE.ConeGeometry(0.08, 0.38, 5);
      geos.push(g);
      for (let k = 0; k < 4; k++) {
        const spike = new THREE.Mesh(g, ice);
        spike.position.set(0, seat + 0.1, cz - L * 0.2 - k * 0.13);
        spike.rotation.x = -0.4;
        parts.add(spike);
      }
    }
    if (kind === 'HORSE') {
      // Thiên Mã: white wings that flap.
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.bezierCurveTo(0.4, 0.5, 1.1, 0.65, 1.5, 0.55);
      shape.lineTo(1.2, 0.3);
      shape.lineTo(1.35, 0.12);
      shape.lineTo(0.95, 0.02);
      shape.lineTo(1.05, -0.18);
      shape.lineTo(0.5, -0.12);
      shape.lineTo(0, -0.15);
      const g = new THREE.ShapeGeometry(shape);
      geos.push(g);
      const wingMat = mat(new THREE.MeshLambertMaterial({ color: 0xfffaf0, emissive: 0xfff0d0, emissiveIntensity: 0.55, side: THREE.DoubleSide }));
      const wings: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * W * 0.35, seat - 0.05, cz + L * 0.12);
        const w = new THREE.Mesh(g, wingMat);
        w.scale.set(sx * 1.6, 1.6, 1.6);
        w.rotation.x = -Math.PI / 2;
        pivot.add(w);
        pivot.userData.side = sx;
        wings.push(pivot);
        parts.add(pivot);
      }
      anims.push((_dt, time) => {
        for (const p of wings) p.rotation.z = (p.userData.side as number) * (0.55 + Math.sin(time * 5) * 0.45);
      });
    }
    // A glowing aura ring under the mount.
    const ringGeo = new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2);
    geos.push(ringGeo);
    const auraMat = mat(new THREE.MeshBasicMaterial({ color: AURA[kind], transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    const ring = new THREE.Mesh(ringGeo, auraMat);
    const r = Math.max(L, W) * 0.62;
    ring.scale.set(r, 1, r);
    ring.position.y = 0.06;
    parts.add(ring);
    anims.push((_dt, time) => {
      auraMat.opacity = 0.4 + Math.sin(time * 4) * 0.2;
      ring.rotation.y = time;
    });
  }

  m.addPart(parts, geos, mats);
  m.root.scale.multiplyScalar(mountScale(lvl));
  if (anims.length > 0) {
    let time = 0;
    m.onUpdate = (dt) => {
      time += dt;
      for (const a of anims) a(dt, time);
    };
  }
}
