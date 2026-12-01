import * as THREE from 'three';
import { CASTLE_TOWER_TOP, ROPE_BRIDGE, castleRopeBridges } from '@sp/shared';

/**
 * Cầu dây between the tower tops (see castleRopeBridges): wooden planks with small gaps, a post at
 * each end and a sagging rope rail on both sides. One merged look per material, built once.
 */
export function buildRopeBridges(): { root: THREE.Group; dispose: () => void } {
  const root = new THREE.Group();
  const plankMat = new THREE.MeshLambertMaterial({ color: 0x8a5a32 });
  const postMat = new THREE.MeshLambertMaterial({ color: 0x5a3a20 });
  const ropeMat = new THREE.MeshLambertMaterial({ color: 0xd8c08a });
  const plankGeo = new THREE.BoxGeometry(ROPE_BRIDGE.width, ROPE_BRIDGE.deck * 0.6, 0.34);
  const postGeo = new THREE.BoxGeometry(0.14, 1.2, 0.14);
  const geos: THREE.BufferGeometry[] = [plankGeo, postGeo];
  const top = CASTLE_TOWER_TOP;
  for (const b of castleRopeBridges()) {
    const dx = b.bx - b.ax;
    const dz = b.bz - b.az;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    // Planks across the walkway, 0.42 m apart.
    const n = Math.max(2, Math.floor(len / 0.42));
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      const plank = new THREE.Mesh(plankGeo, plankMat);
      plank.position.set(b.ax + dx * f, top - ROPE_BRIDGE.deck * 0.3, b.az + dz * f);
      plank.rotation.y = yaw;
      plank.castShadow = true;
      root.add(plank);
    }
    // Posts at both ends, both sides; a sagging rope between them on each side.
    const side = { x: Math.cos(yaw) * (ROPE_BRIDGE.width / 2), z: -Math.sin(yaw) * (ROPE_BRIDGE.width / 2) };
    for (const s of [-1, 1]) {
      for (const end of [0, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(b.ax + dx * end + side.x * s, top + 0.6, b.az + dz * end + side.z * s);
        root.add(post);
      }
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const f = k / 16;
        pts.push(new THREE.Vector3(b.ax + dx * f + side.x * s, top + 1.05 - Math.sin(f * Math.PI) * 0.35, b.az + dz * f + side.z * s));
      }
      const rope = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.035, 5);
      geos.push(rope);
      root.add(new THREE.Mesh(rope, ropeMat));
    }
  }
  return {
    root,
    dispose: () => {
      for (const g of geos) g.dispose();
      plankMat.dispose();
      postMat.dispose();
      ropeMat.dispose();
      root.removeFromParent();
    },
  };
}
