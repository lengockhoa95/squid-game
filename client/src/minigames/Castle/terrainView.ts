import * as THREE from 'three';
import { mazeBoxes, parkourBoxes, parseTerrain, winchPoint, WINCH, sideDir } from '@sp/shared';
import type { MaterialLibrary } from '../../core/MaterialLibrary.ts';
import type { ResourceTracker } from '../../core/ResourceTracker.ts';
import { placeBox } from '../framework/stage.ts';

/**
 * Địa hình meshes: hedge rows of the Mê Cung, stone pillars of the Bãi Parkour and the winch of
 * the Cầu Kéo (with a glowing ring to stand in). The drawbridge itself lives in the hazards view.
 */
export function buildTerrain(parent: THREE.Object3D, terrain: string, materials: MaterialLibrary, res: ResourceTracker): THREE.Group {
  const root = new THREE.Group();
  parent.add(root);
  const unit = res.track(new THREE.BoxGeometry(1, 1, 1));
  const hedge = materials.lambert(0x2f6a2a);
  const hedgeTop = materials.lambert(0x4f9a3a);
  const stone = materials.lambert(0x8a8078);
  const stoneTop = materials.lambert(0xb0a698);
  const wood = materials.lambert(0x7a4f2a);
  const metal = materials.lambert(0x6a6a74);
  parseTerrain(terrain).forEach((t, side) => {
    if (t === 'MAZE') {
      for (const b of mazeBoxes(side)) {
        const body = placeBox(new THREE.Mesh(unit, hedge), b.minX, b.maxX, b.minZ, b.maxZ, 0, b.top - 0.15);
        const top = placeBox(new THREE.Mesh(unit, hedgeTop), b.minX - 0.05, b.maxX + 0.05, b.minZ - 0.05, b.maxZ + 0.05, b.top - 0.15, b.top);
        body.castShadow = top.castShadow = true;
        root.add(body, top);
      }
    }
    if (t === 'PARKOUR') {
      for (const b of parkourBoxes(side)) {
        const body = placeBox(new THREE.Mesh(unit, stone), b.minX + 0.05, b.maxX - 0.05, b.minZ + 0.05, b.maxZ - 0.05, 0, b.top - 0.12);
        const cap = placeBox(new THREE.Mesh(unit, stoneTop), b.minX, b.maxX, b.minZ, b.maxZ, b.top - 0.12, b.top);
        body.castShadow = cap.castShadow = true;
        body.receiveShadow = cap.receiveShadow = true;
        root.add(body, cap);
      }
    }
    if (t === 'DRAWBRIDGE') {
      // Winch: two posts, a drum with rope, and a ring on the ground to stand in.
      const w = winchPoint(side);
      const d = sideDir(side);
      const across = { x: -d.z, z: d.x };
      const g = new THREE.Group();
      g.position.set(w.x, 0, w.z);
      for (const s of [-0.5, 0.5]) {
        const post = new THREE.Mesh(unit, wood);
        post.scale.set(0.18, 1.1, 0.18);
        post.position.set(across.x * s, 0.55, across.z * s);
        g.add(post);
      }
      const drum = new THREE.Mesh(res.track(new THREE.CylinderGeometry(0.22, 0.22, 0.9, 12)), metal);
      drum.position.y = 0.95;
      drum.rotation.set(side % 2 === 0 ? 0 : 0, 0, side % 2 === 0 ? Math.PI / 2 : 0);
      if (side % 2 === 1) drum.rotation.x = Math.PI / 2;
      drum.name = 'drum';
      g.add(drum);
      const ring = new THREE.Mesh(res.track(new THREE.RingGeometry(WINCH.reach - 0.12, WINCH.reach, 32).rotateX(-Math.PI / 2)), res.track(new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.6, depthWrite: false })));
      ring.position.y = 0.04;
      ring.name = 'ring';
      g.add(ring);
      root.add(g);
    }
  });
  return root;
}
