import * as THREE from 'three';
import { fistGeometry } from '../player/fistGeo.ts';
import type { Particles } from './Particles.ts';
import type { WeaponFx } from './WeaponFx.ts';
import { shake } from '../core/CameraManager.ts';

export interface IdleFist {
  holder: THREE.Group;
  setColor(c: number): void;
  dispose(): void;
}

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** White-hot core, coloured rim (fresnel); `core` 0 = only the rim (the outer halo). */
const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uCore;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  float rim = 1.0 - abs(dot(n, normalize(vV)));
  // Core: a solid fist of light, shaded so the knuckles read, white-hot at the edges.
  float lit = 0.4 + 0.75 * max(dot(n, normalize(vec3(0.35, 0.8, 0.5))), 0.0);
  vec3 core = uColor * lit + vec3(1.0) * pow(rim, 2.5) * 0.7;
  // Halo: only the glowing rim.
  float haloA = pow(rim, 2.2) * 0.8;
  gl_FragColor = vec4(mix(uColor, core, uCore), mix(haloA, 1.0, uCore) * uOpacity);
}`;

/**
 * Bát Môn's fists of khí (Quyền ảnh): a rounded fist of light — white core, glowing rim — flying
 * like a comet, energy swirling round its trail, and a starburst where it lands.
 */
export class EnergyFist {
  private readonly fx: Particles;
  private readonly w: WeaponFx;
  private readonly geo: THREE.BufferGeometry;
  /** The floating fists: a hand and one cuff, no forearm (seen from behind it would be a tube). */
  private readonly idleGeo: THREE.BufferGeometry;
  private readonly arcGeo = new THREE.TorusGeometry(1, 0.05, 6, 40, 3.8);
  private readonly coreMat: THREE.ShaderMaterial;

  constructor(fx: Particles, w: WeaponFx) {
    this.fx = fx;
    this.w = w;
    this.geo = fistGeometry();
    this.idleGeo = fistGeometry(false);
    this.coreMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 1 }, uCore: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  /**
   * A fist of light from `from` to `to` in `life` s, `size` m across. `rings` swirling arcs
   * round its trail; `impact` 0 = none, 1 = burst, 2 = a huge one (shakes the ground).
   */
  fly(from: THREE.Vector3, to: THREE.Vector3, color: number, size: number, life: number, rings = 2, impact = 1): void {
    const fx = this.fx;
    const col = new THREE.Color(color);
    const dir = to.clone().sub(from);
    const dist = Math.max(0.01, dir.length());
    dir.divideScalar(dist);
    const holder = new THREE.Group();
    const core = this.coreMat.clone();
    core.uniforms.uColor!.value = col.clone();
    core.blending = THREE.NormalBlending;
    const halo = this.coreMat.clone();
    halo.uniforms.uColor!.value = col.clone();
    halo.uniforms.uCore!.value = 0;
    halo.side = THREE.BackSide;
    const fist = new THREE.Mesh(this.geo, core);
    const glow = new THREE.Mesh(this.geo, halo);
    glow.scale.setScalar(1.12);
    holder.add(fist, glow);
    const arcMat = new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.15), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const arcs: THREE.Mesh[] = [];
    for (let k = 0; k < rings; k++) {
      const arc = new THREE.Mesh(this.arcGeo, arcMat);
      arc.position.z = -0.45 - k * 0.55;
      arc.scale.setScalar(0.62 + k * 0.16);
      arc.rotation.z = k * 2.1;
      holder.add(arc);
      arcs.push(arc);
    }
    // The comet tail: wide colour, white core.
    const tailLen = Math.min(dist, size * 3.2);
    const tails = [
      this.w.ribbon(from, from, color, size * 1.15, life * 1.05, 0.01, 'tail'),
      this.w.ribbon(from, from, 0xffffff, size * 0.45, life * 1.05, 0.01, 'tail'),
    ];
    const pos = new THREE.Vector3();
    const back = new THREE.Vector3();
    let landed = false;
    fx.custom(holder, life, (f, dt) => {
      const g = Math.min(1, f * 1.25);
      pos.lerpVectors(from, to, 1 - (1 - g) * (1 - g) * 0.4 - (1 - g) * 0.6);
      holder.position.copy(pos);
      holder.lookAt(to.x + dir.x, to.y + dir.y, to.z + dir.z);
      holder.scale.setScalar(size * (0.55 + 0.45 * Math.min(1, f * 4)));
      const fade = 1 - Math.max(0, f - 0.8) / 0.2;
      core.uniforms.uOpacity!.value = fade;
      halo.uniforms.uOpacity!.value = fade;
      arcMat.opacity = 0.6 * fade;
      for (let k = 0; k < arcs.length; k++) arcs[k]!.rotation.z += dt * (k % 2 ? -14 : 11);
      back.copy(pos).addScaledVector(dir, -Math.min(tailLen, pos.distanceTo(from)));
      for (const t of tails) t.set(back, pos);
      // Wisps of khí peeling off the tail, sparks.
      const n = Math.min(3, Math.floor(dt * 60 + Math.random()));
      for (let k = 0; k < n; k++) {
        const a = Math.random() * TAU;
        const along = Math.random() * tailLen * 0.8;
        const side = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.7, 0).applyQuaternion(holder.quaternion);
        fx.sprite({
          tex: Math.random() < 0.5 ? 'twirl_01' : 'smoke_01', color,
          pos: { x: pos.x - dir.x * along + side.x * size * 0.4, y: pos.y - dir.y * along + side.y * size * 0.4, z: pos.z - dir.z * along + side.z * size * 0.4 },
          vel: { x: side.x * 2 - dir.x, y: side.y * 2 + 0.5, z: side.z * 2 - dir.z },
          life: 0.35, size: size * 0.5, size1: size * 0.15, spin: 6, opacity: 0.8,
        });
      }
      if (impact > 0 && !landed && g >= 1) {
        landed = true;
        this.impact(to, color, size, impact);
      }
    }, () => {
      core.dispose();
      halo.dispose();
      arcMat.dispose();
    });
    fx.sprite({ tex: 'light_01', color, pos: from, life: 0.15, size: size * 1.4, size1: size * 0.3 });
  }

  /**
   * Tử môn: a giant fist of light comes down out of the sky, knuckles first, slowly then faster,
   * through parting clouds and falling streaks of light; it lands at `at` after `fall` s.
   */
  drop(at: THREE.Vector3, color: number, size: number, fall: number, local: boolean): void {
    const fx = this.fx;
    const col = new THREE.Color(color);
    const high = 26;
    const holder = new THREE.Group();
    const core = this.coreMat.clone();
    core.uniforms.uColor!.value = col.clone();
    core.blending = THREE.NormalBlending;
    const halo = this.coreMat.clone();
    halo.uniforms.uColor!.value = col.clone();
    halo.uniforms.uCore!.value = 0;
    halo.side = THREE.BackSide;
    const glow = new THREE.Mesh(this.geo, halo);
    glow.scale.setScalar(1.1);
    holder.add(new THREE.Mesh(this.geo, core), glow);
    const arcMat = new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.15), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const arcs = [0, 1, 2].map((k) => {
      const arc = new THREE.Mesh(this.arcGeo, arcMat);
      arc.position.z = -0.5 - k * 0.6;
      arc.scale.setScalar(0.7 + k * 0.2);
      holder.add(arc);
      return arc;
    });
    const top = new THREE.Vector3(at.x, at.y + high, at.z);
    const down = new THREE.Vector3(at.x, at.y - 100, at.z);
    // Where it will land: a ring closing in, a glow growing.
    fx.decal('circle_01', color, { x: at.x, y: at.y + 0.08, z: at.z }, 0, 0, size * 2.4, size * 0.9, fall, false, 0.8);
    fx.decal('magic_01', color, { x: at.x, y: at.y + 0.1, z: at.z }, 0, 0, size * 0.4, size * 1.8, fall, true, 0.6);
    // The clouds part over it.
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      fx.sprite({ tex: 'smoke_01', color: 0x50586a, pos: { x: at.x + Math.cos(a) * size * 0.6, y: at.y + high + 2, z: at.z + Math.sin(a) * size * 0.6 }, vel: { x: Math.cos(a) * 6, y: 0, z: Math.sin(a) * 6 }, life: fall + 0.6, size: size * 1.2, size1: size * 1.8, additive: false, opacity: 0.7, spin: 0.4 });
    }
    const pos = new THREE.Vector3();
    let landed = false;
    fx.custom(holder, fall + 0.25, (_f, dt, age) => {
      const g = Math.min(1, age / fall);
      // Slow at first, then crashing down.
      pos.lerpVectors(top, at, g * g * g * 0.65 + g * 0.35);
      pos.y += size * 0.5;
      holder.position.copy(pos);
      holder.lookAt(down);
      holder.scale.setScalar(size * (1 + Math.sin(age * 20) * 0.01));
      for (let k = 0; k < arcs.length; k++) arcs[k]!.rotation.z += dt * (k % 2 ? -6 : 5);
      const fade = landed ? Math.max(0, 1 - (age - fall) / 0.25) : 1;
      core.uniforms.uOpacity!.value = fade;
      halo.uniforms.uOpacity!.value = fade;
      arcMat.opacity = 0.5 * fade;
      if (!landed) {
        // Streaks of light falling with it, and khí torn off its sides.
        const n = Math.min(4, Math.floor(dt * 70 + Math.random()));
        for (let k = 0; k < n; k++) {
          const a = Math.random() * TAU;
          const rr = size * rnd(0.5, 1.4);
          const sy = pos.y + rnd(0, size * 3);
          const p0 = new THREE.Vector3(at.x + Math.cos(a) * rr, sy, at.z + Math.sin(a) * rr);
          this.w.ribbon(p0.clone().add(new THREE.Vector3(0, size * rnd(1.5, 3), 0)), p0, k % 2 ? 0xffffff : color, size * 0.05, 0.25, 0.1, 'tail');
          fx.sprite({ tex: 'twirl_01', color, pos: { x: pos.x + Math.cos(a) * size * 0.5, y: pos.y + size * 0.3, z: pos.z + Math.sin(a) * size * 0.5 }, vel: { x: Math.cos(a) * 3, y: 6, z: Math.sin(a) * 3 }, life: 0.4, size: size * 0.35, size1: size * 0.1, spin: 5, opacity: 0.8 });
        }
      }
      if (!landed && g >= 1) {
        landed = true;
        const hit = new THREE.Vector3(at.x, at.y + 1, at.z);
        this.impact(hit, color, size * 0.9, 2);
        fx.decal('circle_01', 0xffffff, { x: at.x, y: at.y + 0.1, z: at.z }, 0, 0, size, size * 4.5, 0.5, true, 0.9);
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * TAU;
          fx.sprite({ tex: 'smoke_01', color: 0x9a8a72, pos: { x: at.x + Math.cos(a) * size * 0.6, y: at.y + 0.4, z: at.z + Math.sin(a) * size * 0.6 }, vel: { x: Math.cos(a) * 9, y: 1, z: Math.sin(a) * 9 }, life: 0.9, size: size * 0.5, size1: size * 1.1, additive: false, opacity: 0.6, spin: 1 });
        }
        shake(local ? 0.7 : 0.25);
      }
    }, () => {
      core.dispose();
      halo.dispose();
      arcMat.dispose();
    });
  }

  /** The starburst where a fist lands: flash, star, rays of light, a ring of khí over the ground. */
  impact(at: THREE.Vector3, color: number, size: number, power = 1): void {
    const fx = this.fx;
    const big = power >= 2;
    fx.sprite({ tex: 'light_01', color: 0xffffff, pos: at, life: 0.18, size: size * 1.2, size1: size * 2.6, opacity: 0.9 });
    fx.sprite({ tex: 'star_01', color, pos: at, life: 0.3, size: size * 1.5, size1: size * 3.2, spin: 3 });
    fx.sprite({ tex: 'magic_01', color, pos: at, life: 0.35, size: size * 0.8, size1: size * 2.8, spin: -5, opacity: 0.8 });
    // Rays bursting out (fanned up and out, like a splash of light).
    const rays = big ? 16 : 9;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * TAU + rnd(-0.2, 0.2);
      const up = rnd(0.1, 0.9);
      const len = size * rnd(1.2, 2.2) * (big ? 1.5 : 1);
      const end = new THREE.Vector3(at.x + Math.cos(a) * len * (1 - up * 0.5), at.y + up * len, at.z + Math.sin(a) * len * (1 - up * 0.5));
      this.w.ribbon(at, end, k % 3 === 0 ? 0xffffff : color, size * 0.22, 0.22, 0.05, 'spike');
    }
    const ground = Math.max(0.06, at.y - 1); // fists fly about 1 m over the floor
    fx.decal('circle_01', color, { x: at.x, y: ground, z: at.z }, 0, 0, size * 0.6, size * (big ? 5 : 2.8), big ? 0.6 : 0.4, true, 0.85);
    fx.decal('magic_01', color, { x: at.x, y: ground + 0.02, z: at.z }, 0, 0, size * 1.5, size * (big ? 4 : 2.2), 0.45, true, 0.7);
    fx.sparks({ x: at.x, y: at.y, z: at.z }, color, big ? 24 : 10, big ? 12 : 7);
    if (big) this.w.groundHit({ x: at.x, y: 0.05, z: at.z }, 3);
  }

  /** A fist of khí that just floats (the pair beside a Bát Môn master from Truyền thuyết): the caller moves it. */
  idle(color: number): IdleFist {
    const col = new THREE.Color(color);
    const core = this.coreMat.clone();
    core.uniforms.uColor!.value = col.clone();
    core.blending = THREE.NormalBlending;
    const halo = this.coreMat.clone();
    halo.uniforms.uColor!.value = col.clone();
    halo.uniforms.uCore!.value = 0;
    halo.side = THREE.BackSide;
    const glow = new THREE.Mesh(this.idleGeo, halo);
    glow.scale.setScalar(1.12);
    const holder = new THREE.Group();
    holder.add(new THREE.Mesh(this.idleGeo, core), glow);
    return {
      holder,
      setColor: (c: number) => {
        col.setHex(c);
        (core.uniforms.uColor!.value as THREE.Color).copy(col);
        (halo.uniforms.uColor!.value as THREE.Color).copy(col);
      },
      dispose: () => {
        core.dispose();
        halo.dispose();
      },
    };
  }

  dispose(): void {
    this.geo.dispose();
    this.idleGeo.dispose();
    this.arcGeo.dispose();
    this.coreMat.dispose();
  }
}
