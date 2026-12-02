import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** A rounded box (superellipsoid): `w` × `h` × `d`, corners rounded by `e` (0 = box, 1 = ball). */
export function roundBox(w: number, h: number, d: number, e = 0.35): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 20, 14);
  const p = g.attributes.position as THREE.BufferAttribute;
  const f = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)) * w / 2, f(p.getY(i)) * h / 2, f(p.getZ(i)) * d / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * A fist about 1 m across, knuckles towards +z, back of the hand up: the hand, four curled fingers
 * with gaps between, knuckles, the thumb across the front, an armoured wrist with a cuff.
 */
export function fistGeometry(forearm = true): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(roundBox(0.98, 0.72, 0.8, 0.4).translate(0, 0.02, -0.02));
  for (let k = 0; k < 4; k++) {
    const x = -0.36 + k * 0.24;
    const short = k === 0 || k === 3 ? 0.06 : 0;
    // The curled finger (its middle and tip folded under), and the knuckle on top.
    parts.push(roundBox(0.215, 0.56 - short, 0.32, 0.45).translate(x, -0.04 + short / 2, 0.38 - short * 0.5));
    parts.push(new THREE.SphereGeometry(0.135, 12, 10).scale(1, 0.85, 1).translate(x, 0.24 - short * 0.5, 0.36 - short));
  }
  parts.push(roundBox(0.56, 0.21, 0.24, 0.5).rotateY(0.2).rotateZ(-0.12).translate(-0.12, -0.3, 0.5));
  // Wrist and forearm, a cuff round it (`forearm` false: just the first cuff — the hand sits on a real arm).
  if (forearm) parts.push(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 18, 1, false).rotateX(Math.PI / 2).translate(0, 0, -0.75));
  parts.push(new THREE.TorusGeometry(0.37, 0.07, 8, 24).translate(0, 0, -0.45));
  if (forearm) parts.push(new THREE.TorusGeometry(0.38, 0.06, 8, 24).translate(0, 0, -0.95));
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  for (const p of parts) p.dispose();
  return merged;
}
