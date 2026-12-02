import * as THREE from 'three';

/**
 * Phi Tiêu Phân Ảnh: one thick four-point ninja star with a round hole in the hub, bevelled edges
 * (lies in the XY plane, centred, ~1 m across before scaling). Shared by the hand, the flying stars,
 * the stuck ones and the giant Phong Ma.
 */
let geo: THREE.BufferGeometry | null = null;
export function shurikenGeometry(): THREE.BufferGeometry {
  if (geo) return geo;
  const shape = new THREE.Shape();
  const POINTS = 4;
  const outer = 0.5;
  const inner = 0.15;
  for (let k = 0; k < POINTS; k++) {
    const a = (k / POINTS) * Math.PI * 2 + Math.PI / 2;
    // Tip, then a curved notch back to the hub (the blade sweeps a little: it reads as spinning).
    const tip = { x: Math.cos(a) * outer, y: Math.sin(a) * outer };
    const b = a + Math.PI / POINTS;
    const valley = { x: Math.cos(b) * inner, y: Math.sin(b) * inner };
    const ctrl = { x: Math.cos(a + 0.55) * inner * 1.6, y: Math.sin(a + 0.55) * inner * 1.6 };
    if (k === 0) shape.moveTo(tip.x, tip.y);
    else shape.lineTo(tip.x, tip.y);
    shape.quadraticCurveTo(ctrl.x, ctrl.y, valley.x, valley.y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.07, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.025, bevelSegments: 2, curveSegments: 8 });
  geo.translate(0, 0, -0.035);
  geo.computeVertexNormals();
  return geo;
}

let mat: THREE.MeshStandardMaterial | null = null;
/** Blackened steel with a faint sheen on the edges. */
export function shurikenMaterial(): THREE.MeshStandardMaterial {
  mat ??= new THREE.MeshStandardMaterial({ color: 0x2a2d34, metalness: 0.75, roughness: 0.35, emissive: 0x08090c });
  return mat;
}
